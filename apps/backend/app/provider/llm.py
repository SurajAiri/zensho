from litellm import acompletion
from loguru import logger


async def acall_llm(
    prompt: str,
    sys_prompt: str | None = None,
    # model: str = "groq/qwen/qwen3-32b",
    model: str = "groq/openai/gpt-oss-120b",
    api_key: str | None = None,
    base_url: str | None = None,
) -> str:
    msgs = []
    if sys_prompt:
        msgs.append({"role": "system", "content": sys_prompt})
    msgs.append({"role": "user", "content": prompt})
    # logger.debug(f"LLM Prompt: {prompt[:200]} {'...' if len(prompt) > 200 else ''}")
    logger.debug(f"User response: {msgs}")
    response = await acompletion(
        model=model,
        messages=msgs,
        stream=False,
        temperature=0.2,
        # max_tokens=2048,
        api_key=api_key,
        base_url=base_url,
        # reasoning_effort="medium",
    )
    msg = str(response.choices[0].message.content)
    # remove think with reasoning if it exists inside tag <think>...</think>
    import re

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
