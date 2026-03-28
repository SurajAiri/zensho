import re

from loguru import logger
from pydantic import BaseModel

from app.core.rough_cut.base import BaseFinalCutEditor
from app.models.rough_cut import CutStatus, RoughCutModel, RoughCutSegment
from app.models.transcribe import TranscriptModel
from app.models.video import VideoType
from app.prompts import get_rough_cut_prompt
from app.provider.llm import acall_llm
from app.utils.constants import ROUGH_CUT_SILENCE_THRESHOLD


class ScriptRoughCutEditor(BaseFinalCutEditor):
    async def edit(
        self,
        transcript: TranscriptModel,
        video_type: VideoType = VideoType.FACECAM,
        model: str | None = None,
    ) -> RoughCutModel:
        prompt = self.get_prompt(transcript, video_type)
        response = await acall_llm(prompt, model=model)
        # Pass transcript to decode so we can map the refined text back to timestamps
        logger.debug(f"LLM refined script: \n{response}\n--- End of LLM response ---")
        return self._decode(response, transcript)

    def get_prompt(
        self,
        transcript: TranscriptModel,
        video_type: VideoType = VideoType.FACECAM,
    ) -> str:
        template = get_rough_cut_prompt(video_type)
        return template.format(transcript=self._encode(transcript))

    def _encode(self, transcript: TranscriptModel) -> str:
        """Convert the transcript into a plain-text script fed to the LLM.

        Silence gaps between segments are injected explicitly so the model
        understands the pacing and treats them as natural pause points — not
        words to keep or cut.
        """
        script = ""
        for i, segment in enumerate(transcript.segments):
            if i != 0:
                gap = segment.start - transcript.segments[i - 1].end
                if gap > ROUGH_CUT_SILENCE_THRESHOLD:
                    script += " " + f"(silence {gap:.2f} seconds)" + " "
            script += segment.text + " "
        return script.strip()

    def _decode(
        self, refined_script: str, transcript: TranscriptModel
    ) -> RoughCutModel:
        """Align the LLM-refined script back to the original transcript words.

        Strategy — LCS with "last-occurrence wins" tie-breaking
        --------------------------------------------------------
        The LLM is given the full transcript and asked to return only the words
        worth keeping (bad takes / fillers removed).  We need to map those kept
        words back onto their original timestamps.

        1. Build a flat per-word list from the transcript (with timing info).
        2. Normalize each word individually (lowercase, strip punctuation).
           Keep a mapping from raw_token_idx → flat_words_idx so that words
           that normalize to an empty string (e.g. "--", "...") are skipped
           without breaking the index alignment.
        3. Run a Longest-Common-Subsequence (LCS) DP between raw_tokens and
           refined_tokens.  LCS is correct even when the LLM removes a block
           from the middle of the transcript.
        4. Backtrack the DP table preferring to skip refined tokens before raw
           tokens on ties — this is the "last-occurrence wins" rule: when the
           same phrase exists multiple times in the raw audio (repeated takes),
           we keep the rightmost (latest) occurrence.
        5. If the LCS is too short (LLM paraphrased rather than cut), fall back
           to marking everything as VALID so we never silently discard content.
        6. Group consecutive words by their VALID/INVALID label into segments.
        """

        # ------------------------------------------------------------------ #
        # 1.  Flatten transcript → list of WordMeta                          #
        # ------------------------------------------------------------------ #
        class WordMeta(BaseModel):
            word: str  # original word from transcript
            start: float
            end: float
            is_valid: bool = False

        flat_words: list[WordMeta] = []

        for segment in transcript.segments:
            if not segment.words:
                continue
            for i, word in enumerate(segment.words):
                start_time = segment.word_start_times[i]
                if i + 1 < len(segment.word_start_times):
                    end_time = segment.word_start_times[i + 1]
                else:
                    end_time = segment.end
                flat_words.append(WordMeta(word=word, start=start_time, end=end_time))

        if not flat_words:  # maybe raise this issue
            return RoughCutModel(
                segments=[],
                extras={
                    "refined_script": refined_script,
                    "error": "no words in transcript",
                },
                duration=transcript.duration,
            )

        # ------------------------------------------------------------------ #
        # 2.  Normalize — per-word to avoid index drift                      #
        # ------------------------------------------------------------------ #
        def _normalize_word(w: str) -> str:
            """Lowercase and strip all non-alphanumeric characters."""
            return re.sub(r"[^\w]", "", w.lower())

        def _normalize_text(text: str) -> list[str]:
            """Normalize a free-form text blob (e.g. LLM output).

            Removes silence markers, lowercases, strips punctuation, and splits
            on whitespace.  Empty tokens are filtered out.
            """
            clean = re.sub(r"\(silence[\s\d\.]+seconds\)", "", text.lower())
            tokens = re.sub(r"[^\w\s]", "", clean).split()
            return [t for t in tokens if t]

        # Build raw_tokens keeping a mapping raw_token_idx → flat_words_idx
        # so that words normalising to "" (punctuation-only) don't shift
        # indices.
        raw_tokens: list[str] = []
        raw_to_flat: list[
            int
        ] = []  # raw_tokens[i] came from flat_words[raw_to_flat[i]]

        for flat_idx, wm in enumerate(flat_words):
            token = _normalize_word(wm.word)
            if token:  # skip words that are purely punctuation
                raw_tokens.append(token)
                raw_to_flat.append(flat_idx)

        refined_tokens = _normalize_text(refined_script)

        # ------------------------------------------------------------------ #
        # 3.  LCS via DP                                                      #
        # ------------------------------------------------------------------ #
        n, m = len(raw_tokens), len(refined_tokens)

        # Use a space-optimised rolling array (two rows) — O(n) space
        # We still need the full table for backtracking, so keep it all.
        # For typical transcripts (few hundred words) this is fine (<1 MB).
        dp: list[list[int]] = [[0] * (m + 1) for _ in range(n + 1)]

        for i in range(1, n + 1):
            for j in range(1, m + 1):
                if raw_tokens[i - 1] == refined_tokens[j - 1]:
                    dp[i][j] = dp[i - 1][j - 1] + 1
                else:
                    dp[i][j] = max(dp[i - 1][j], dp[i][j - 1])

        lcs_length = dp[n][m]

        # ------------------------------------------------------------------ #
        # 4.  Backtrack with "prefer skipping refined" on ties               #
        #     → last occurrence of repeated phrases wins                      #
        # ------------------------------------------------------------------ #
        matched_raw_indices: set[int] = set()  # indices into raw_tokens

        i, j = n, m
        while i > 0 and j > 0:
            if raw_tokens[i - 1] == refined_tokens[j - 1]:
                matched_raw_indices.add(i - 1)
                i -= 1
                j -= 1
            elif dp[i][j - 1] >= dp[i - 1][j]:
                # Skip refined token (look for it earlier in raw).
                # This ensures that when the same phrase repeats in raw, we
                # match the LATER (rightmost) one.
                j -= 1
            else:
                i -= 1  # skip raw token (it's not in the refined output)

        # ------------------------------------------------------------------ #
        # 5.  Fallback: if LCS is suspiciously short the LLM probably        #
        #     paraphrased — mark everything as VALID rather than losing data  #
        # ------------------------------------------------------------------ #
        # Divide by min(n, m), NOT m.                                        #
        # Rationale: min(n, m) is the maximum possible LCS length — you can  #
        # never match more words than the shorter sequence has.  Dividing by #
        # m alone causes a false fallback when the LLM ADDS extra words (m   #
        # grows while lcs_length stays the same, ratio artificially drops),  #
        # which would discard all the cut information the LLM produced.      #
        # Extra refined words that don't appear in raw are cleanly skipped   #
        # during backtracking (j -= 1 path) and never hurt alignment.        #
        MINIMUM_LCS_RATIO = 0.3
        denominator = min(n, m)
        lcs_ratio = lcs_length / denominator if denominator > 0 else 1.0

        if lcs_ratio < MINIMUM_LCS_RATIO:
            # We can't trust the alignment; keep everything.
            for fw in flat_words:
                fw.is_valid = True
        else:
            # Map matched raw indices back to flat_words via raw_to_flat
            matched_flat_indices: set[int] = {
                raw_to_flat[ri] for ri in matched_raw_indices
            }
            for flat_idx, fw in enumerate(flat_words):
                fw.is_valid = flat_idx in matched_flat_indices

        # ------------------------------------------------------------------ #
        # 6.  Group consecutive words into RoughCutSegments                  #
        #     Insert explicit SILENCE segments for time gaps > threshold     #
        # ------------------------------------------------------------------ #
        final_segments: list[RoughCutSegment] = []
        current_status = flat_words[0].is_valid
        current_buffer: list[WordMeta] = []

        def _flush() -> None:
            if not current_buffer:
                return
            final_segments.append(
                RoughCutSegment(
                    text=" ".join(w.word for w in current_buffer),
                    start=current_buffer[0].start,
                    end=current_buffer[-1].end,
                    word_start_times=[w.start for w in current_buffer],
                    status=CutStatus.VALID if current_status else CutStatus.INVALID,
                )
            )

        def _insert_silence(gap_start: float, gap_end: float) -> None:
            """Insert a SILENCE segment for a detected time gap."""
            if gap_end > gap_start:
                final_segments.append(
                    RoughCutSegment(
                        text="",
                        start=gap_start,
                        end=gap_end,
                        word_start_times=[],
                        status=CutStatus.SILENCE,
                    )
                )

        prev_word_end: float | None = None

        for fw in flat_words:
            # Check for silence gap between the previous word and this one
            if prev_word_end is not None:
                gap = fw.start - prev_word_end
                if gap > ROUGH_CUT_SILENCE_THRESHOLD:
                    # Flush current buffer before inserting silence
                    _flush()
                    current_buffer = []
                    current_status = fw.is_valid
                    _insert_silence(prev_word_end, fw.start)

            # Status change also triggers a flush (VALID ↔ INVALID boundary)
            if current_buffer and fw.is_valid != current_status:
                _flush()
                current_buffer = []
                current_status = fw.is_valid

            current_buffer.append(fw)
            prev_word_end = fw.end

        _flush()
        final_segments.sort(key=lambda s: s.start)

        return RoughCutModel(
            segments=final_segments,
            duration=transcript.duration,
            extras={"refined_script": refined_script},
        )
