import re

from litellm import acompletion
from loguru import logger


async def acall_llm(
    prompt: str,
    sys_prompt: str | None = None,
    model: str | None = None,
    api_key: str | None = None,
    base_url: str | None = None,
) -> str:
    """Call an LLM via litellm.

    If model/api_key/base_url are not provided, they are resolved from
    AppConfigManager (which reads config.json + .env).

    Args:
        prompt: The user prompt to send.
        sys_prompt: Optional system prompt.
        model: Full model string in litellm format (e.g. 'groq/qwen/qwen3-32b').
               If None, uses config's default_model.
        api_key: Override API key. If None, resolved from provider config.
        base_url: Override base URL. If None, resolved from provider config.

    Returns:
        The LLM response text with <think> tags stripped.

    Raises:
        ValueError: If the LLM returns empty or provider is not configured.
    """
    # Resolve model/credentials from config if not explicitly provided
    if model is None or api_key is None:
        from app.config.config import AppConfigManager

        manager = AppConfigManager()
        params = manager.get_llm_params_litellm(model)
        model = model or params.model
        api_key = api_key or params.api_key
        if base_url is None:
            base_url = params.base_url

    msgs = []
    if sys_prompt:
        msgs.append({"role": "system", "content": sys_prompt})
    msgs.append({"role": "user", "content": prompt})

    logger.debug(
        f"LLM call: model={model}, prompt_len={len(prompt)}, "
        f"has_system={'yes' if sys_prompt else 'no'}"
    )

    response = await acompletion(
        model=model,
        messages=msgs,
        stream=False,
        temperature=0.2,
        api_key=api_key,
        base_url=base_url,
    )
    msg = str(response.choices[0].message.content)

    # Remove <think>...</think> reasoning blocks if present
    msg = (
        ""
        if msg.count("<think>") > msg.count("</think>")
        else re.sub(r"<think>.*?</think>", "", msg, flags=re.DOTALL).strip()
    )

    if not msg or msg == "":
        logger.warning("LLM returned an empty response.")
        from pydantic import TypeAdapter

        adapter = TypeAdapter(type(response))
        logger.debug(f"LLM Empty Message Content: {adapter.dump_json(response)}")
        raise ValueError("LLM returned an empty response.")

    logger.debug(f"LLM Response: {msg[:500]} {'...' if len(msg) > 500 else ''}")
    return msg
