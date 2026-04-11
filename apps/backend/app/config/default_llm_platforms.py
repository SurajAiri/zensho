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
            "groq/openai/gpt-oss-120b",
            "groq/openai/gpt-oss-20b",
            "groq/llama-3.3-70b-versatile",
        ],
    ),
    LlmProviderConfig(
        slug="gemini",
        name="Google Gemini",
        base_url="https://generativelanguage.googleapis.com/v1beta/openai",
        api_key_env_var="GEMINI_API_KEY",
        enabled=False,
        models=[
            "gemini/gemini-2.5-flash",
            "gemini/gemini-2.5-pro",
            "gemini/gemini-2.5-flash-lite",
            "gemini/gemini-3.1-flash-lite-preview",
            "gemini/gemini-3.1-flash-live-preview",
            "gemini/gemini-3-flash-preview"
        ],
    ),
]
