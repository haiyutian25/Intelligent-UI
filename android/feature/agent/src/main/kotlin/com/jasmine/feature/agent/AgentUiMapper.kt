package com.jasmine.feature.agent

import com.jasmine.core.common.AppError
import com.jasmine.core.ui.UiText
import com.jasmine.core.ui.toGeneralUiText

/** Feature 私有错误文案映射：Agent/供应商业务错误由本模块解析，其余委托通用映射。 */
internal fun AppError.toAgentUiText(): UiText = when (this) {
    is AppError.Business -> UiText.RawString(message ?: "请求失败：$code")
    is AppError.Validation -> UiText.RawString(
        violations.joinToString("；") { violation ->
            violation.message ?: "${violation.field}: ${violation.code}"
        },
    )
    else -> toGeneralUiText() ?: UiText.RawString("操作暂时不可用")
}
