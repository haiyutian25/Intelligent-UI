package com.jasmine.domain.model

/** 模型供应商配置：默认接 DeepSeek，其它兼容 OpenAI Chat Completions 的服务也可填。 */
data class ProviderConfig(
    val apiKey: String = "",
    val baseUrl: String = DEFAULT_BASE_URL,
    val model: String = DEFAULT_MODEL,
    val systemPrompt: String = DEFAULT_SYSTEM_PROMPT,
) {
    val isConfigured: Boolean get() = apiKey.isNotBlank()

    companion object {
        const val DEFAULT_BASE_URL = "https://api.deepseek.com"
        const val DEFAULT_MODEL = "deepseek-flash"
        const val DEFAULT_SYSTEM_PROMPT = "你是一个简洁、友好的中文助手。"
    }
}
