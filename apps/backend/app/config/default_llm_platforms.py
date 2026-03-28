from app.models import LlmProviderConfig

default_llm_configs: list[LlmProviderConfig] = [
    LlmProviderConfig(
        slug="groq",
        name="Groq",
        base_url="https://api.groq.com/openai/v1",
        api_key_env_var="GROQ_API_KEY",
        enabled=True,  # enabled by default for backward compatibility
        models=[
            "groq/qwen/qwen3-32b",
            "groq/llama-3.3-70b-versatile",
            "groq/llama-3.1-8b-instant",
            "groq/meta-llama/llama-4-scout-17b-16e-instruct",
        ],
    ),
    LlmProviderConfig(
        slug="gemini",
        name="Google Gemini",
        base_url="https://generativelanguage.googleapis.com/v1beta/openai",
        api_key_env_var="GEMINI_API_KEY",
        models=[
            "gemini/gemini-2.5-flash",
            "gemini/gemini-2.0-flash",
            "gemini/gemini-2.0-flash-lite",
        ],
    ),
    LlmProviderConfig(
        slug="openai",
        name="OpenAI",
        api_key_env_var="OPENAI_API_KEY",
        models=[
            "openai/gpt-4o",
            "openai/gpt-4o-mini",
            "openai/gpt-4.1-mini",
        ],
    ),
    LlmProviderConfig(
        slug="anthropic",
        name="Anthropic",
        api_key_env_var="ANTHROPIC_API_KEY",
        models=[
            "anthropic/claude-sonnet-4-20250514",
            "anthropic/claude-3-5-haiku-20241022",
        ],
    ),
]
