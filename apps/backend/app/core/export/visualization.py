"""
Rough Cut Visualization Exporter
=================================
Generates a **single** HTML file for the entire project that visually shows
the rough cut decisions across all videos:

  • **VALID** words — green, kept in final export
  • **INVALID** words — red with strikethrough, removed by AI
  • **SILENCE** gaps — gray, empty time gaps between words

Usage::

    from ai_video_editor.core.export.visualization import export_project_visualization

    html_path = export_project_visualization(videos, out_dir, "My Project")
"""

import os
from html import escape

from loguru import logger

from app.models import VideoAssetModel
from app.models.rough_cut import CutStatus, RoughCutModel


def export_project_visualization(
    videos: list[VideoAssetModel],
    out_dir: str,
    project_name: str = "Project",
) -> str:
    """Generate a single HTML visualization covering all videos in the project.

    Returns the path to the generated HTML file.
    """
    # Build per-video sections
    video_sections: list[str] = []
    totals = {
        "valid": 0,
        "invalid": 0,
        "silence": 0,
        "valid_dur": 0.0,
        "invalid_dur": 0.0,
        "silence_dur": 0.0,
        "total_dur": 0.0,
    }

    for va in videos:
        cut: RoughCutModel | None = va.rough_cut_human or va.rough_cut_ai
        if cut is None:
            continue
        section, stats = _build_video_section(va, cut)
        video_sections.append(section)
        totals["valid"] += stats["valid"]
        totals["invalid"] += stats["invalid"]
        totals["silence"] += stats["silence"]
        totals["valid_dur"] += stats["valid_dur"]
        totals["invalid_dur"] += stats["invalid_dur"]
        totals["silence_dur"] += stats["silence_dur"]
        totals["total_dur"] += stats["total_dur"]

    if not video_sections:
        raise ValueError("No videos with rough cuts to visualize.")

    kept_pct = (
        (totals["valid_dur"] / totals["total_dur"] * 100)
        if totals["total_dur"] > 0
        else 0
    )

    html = _HTML_TEMPLATE.format(
        project_name=escape(project_name),
        video_count=len(video_sections),
        total_dur=totals["total_dur"],
        valid_count=totals["valid"],
        valid_dur=totals["valid_dur"],
        invalid_count=totals["invalid"],
        invalid_dur=totals["invalid_dur"],
        silence_count=totals["silence"],
        silence_dur=totals["silence_dur"],
        final_dur=totals["valid_dur"],
        kept_pct=kept_pct,
        video_sections="\n".join(video_sections),
    )

    os.makedirs(out_dir, exist_ok=True)
    html_path = os.path.join(out_dir, "rough_cut_visualization.html")
    with open(html_path, "w", encoding="utf-8") as f:
        f.write(html)

    logger.info(f"✅ Rough cut visualization → {html_path}")
    return html_path


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------


def _build_video_section(va: VideoAssetModel, cut: RoughCutModel) -> tuple[str, dict]:
    """Build the HTML block for one video and return (html, stats_dict)."""
    segments = sorted(cut.segments, key=lambda s: s.start)

    stats = {
        "valid": sum(1 for s in segments if s.status == CutStatus.VALID),
        "invalid": sum(1 for s in segments if s.status == CutStatus.INVALID),
        "silence": sum(1 for s in segments if s.status == CutStatus.SILENCE),
        "valid_dur": sum(
            s.end - s.start for s in segments if s.status == CutStatus.VALID
        ),
        "invalid_dur": sum(
            s.end - s.start for s in segments if s.status == CutStatus.INVALID
        ),
        "silence_dur": sum(
            s.end - s.start for s in segments if s.status == CutStatus.SILENCE
        ),
        "total_dur": cut.duration,
    }

    # Segment spans
    spans = []
    for seg in segments:
        css = {CutStatus.VALID: "valid", CutStatus.INVALID: "invalid"}.get(
            seg.status, "silence"
        )
        label = css.upper()
        text = escape(seg.text) if seg.text.strip() else "···"
        time_range = f"{seg.start:.2f}s – {seg.end:.2f}s"
        dur = f"{seg.end - seg.start:.2f}s"
        spans.append(
            f'<span class="segment {css}" '
            f'title="{label}: {time_range} ({dur})">{text}</span>'
        )

    # Timeline bar
    total = cut.duration or 1.0
    bar_parts = []
    for seg in segments:
        css = {CutStatus.VALID: "valid", CutStatus.INVALID: "invalid"}.get(
            seg.status, "silence"
        )
        w = ((seg.end - seg.start) / total) * 100
        tip = f"{css.upper()}: {seg.start:.2f}s–{seg.end:.2f}s ({seg.end - seg.start:.2f}s)"
        bar_parts.append(
            f'<div class="seg {css}" style="width:{w:.2f}%" title="{tip}"></div>'
        )

    kept_pct = (
        (stats["valid_dur"] / stats["total_dur"] * 100) if stats["total_dur"] > 0 else 0
    )

    section = f"""
    <div class="video-section">
      <h2>{escape(va.name)}</h2>
      <p class="video-meta">{stats["valid"]} kept · {stats["invalid"]} removed · {stats["silence"]} silence · {stats["valid_dur"]:.1f}s final ({kept_pct:.0f}%)</p>
      <div class="transcript">{"".join(spans)}</div>
      <div class="timeline-bar">{"".join(bar_parts)}</div>
    </div>"""
    return section, stats


_HTML_TEMPLATE = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Rough Cut — {project_name}</title>
<style>
  :root {{
    --bg: #0f0f0f;
    --surface: #1a1a2e;
    --text: #e0e0e0;
    --valid: #2ecc71;
    --valid-bg: rgba(46,204,113,0.12);
    --invalid: #e74c3c;
    --invalid-bg: rgba(231,76,60,0.12);
    --silence: #7f8c8d;
    --silence-bg: rgba(127,140,141,0.12);
    --accent: #3498db;
    --border: #2c3e50;
  }}
  * {{ margin: 0; padding: 0; box-sizing: border-box; }}
  body {{
    font-family: 'Inter', 'SF Pro Display', -apple-system, system-ui, sans-serif;
    background: var(--bg); color: var(--text);
    padding: 2rem; line-height: 1.7;
  }}
  .container {{ max-width: 960px; margin: 0 auto; }}
  h1 {{ font-size: 1.6rem; font-weight: 600; color: #fff; margin-bottom: 0.3rem; }}
  .subtitle {{ color: var(--silence); font-size: 0.9rem; margin-bottom: 1.5rem; }}

  .stats {{
    display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
    gap: 0.8rem; margin-bottom: 2rem;
  }}
  .stat {{
    background: var(--surface); border: 1px solid var(--border);
    border-radius: 10px; padding: 1rem 1.2rem;
  }}
  .stat .label {{ color: var(--silence); font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.05em; }}
  .stat .value {{ font-size: 1.5rem; font-weight: 700; margin-top: 0.2rem; }}
  .stat.valid .value  {{ color: var(--valid); }}
  .stat.invalid .value {{ color: var(--invalid); }}
  .stat.silence .value {{ color: var(--silence); }}
  .stat.total .value   {{ color: var(--accent); }}

  .legend {{
    display: flex; gap: 1.5rem; margin-bottom: 1.5rem; flex-wrap: wrap;
  }}
  .legend-item {{ display: flex; align-items: center; gap: 0.4rem; font-size: 0.85rem; }}
  .legend-dot {{ width: 12px; height: 12px; border-radius: 3px; }}
  .legend-dot.valid   {{ background: var(--valid); }}
  .legend-dot.invalid {{ background: var(--invalid); }}
  .legend-dot.silence {{ background: var(--silence); }}

  /* Video sections */
  .video-section {{
    background: var(--surface); border: 1px solid var(--border);
    border-radius: 12px; padding: 1.5rem; margin-bottom: 1.2rem;
  }}
  .video-section h2 {{ font-size: 1.1rem; font-weight: 600; color: #fff; margin-bottom: 0.2rem; }}
  .video-meta {{ color: var(--silence); font-size: 0.8rem; margin-bottom: 0.8rem; }}

  .transcript {{ font-size: 1.05rem; line-height: 2; margin-bottom: 0.8rem; }}

  .segment {{
    padding: 2px 5px; border-radius: 4px; cursor: default; transition: opacity 0.15s;
  }}
  .segment:hover {{ opacity: 0.8; }}
  .segment.valid   {{ color: var(--valid); background: var(--valid-bg); }}
  .segment.invalid {{
    color: var(--invalid); background: var(--invalid-bg);
    text-decoration: line-through; text-decoration-thickness: 2px;
  }}
  .segment.silence {{
    color: var(--silence); background: var(--silence-bg);
    font-style: italic; font-size: 0.85rem;
  }}

  .timeline-bar {{
    display: flex; height: 22px; border-radius: 5px; overflow: hidden;
    background: #111; border: 1px solid var(--border);
  }}
  .timeline-bar .seg {{ height: 100%; transition: opacity 0.15s; cursor: default; }}
  .timeline-bar .seg:hover {{ opacity: 0.7; }}
  .timeline-bar .seg.valid   {{ background: var(--valid); }}
  .timeline-bar .seg.invalid {{ background: var(--invalid); opacity: 0.5; }}
  .timeline-bar .seg.silence {{ background: var(--silence); opacity: 0.3; }}

  .footer {{
    margin-top: 2rem; text-align: center; color: var(--silence); font-size: 0.75rem;
  }}
</style>
</head>
<body>
<div class="container">
  <h1>Rough Cut — {project_name}</h1>
  <p class="subtitle">{video_count} video(s) · {total_dur:.1f}s total</p>

  <div class="stats">
    <div class="stat valid">
      <div class="label">Kept</div>
      <div class="value">{valid_count} <small style="font-size:0.6em;font-weight:400">({valid_dur:.1f}s)</small></div>
    </div>
    <div class="stat invalid">
      <div class="label">Removed</div>
      <div class="value">{invalid_count} <small style="font-size:0.6em;font-weight:400">({invalid_dur:.1f}s)</small></div>
    </div>
    <div class="stat silence">
      <div class="label">Silence</div>
      <div class="value">{silence_count} <small style="font-size:0.6em;font-weight:400">({silence_dur:.1f}s)</small></div>
    </div>
    <div class="stat total">
      <div class="label">Final Duration</div>
      <div class="value">{final_dur:.1f}s <small style="font-size:0.6em;font-weight:400">({kept_pct:.0f}%)</small></div>
    </div>
  </div>

  <div class="legend">
    <div class="legend-item"><div class="legend-dot valid"></div> Valid (kept)</div>
    <div class="legend-item"><div class="legend-dot invalid"></div> Invalid (removed)</div>
    <div class="legend-item"><div class="legend-dot silence"></div> Silence (gap)</div>
  </div>

  {video_sections}

  <p class="footer">Generated by AI Video Editor</p>
</div>
</body>
</html>"""
