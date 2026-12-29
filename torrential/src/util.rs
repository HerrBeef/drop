use log::error;
use reqwest::StatusCode;

#[derive(Debug)]
pub struct ErrorOption(Result<StatusCode, anyhow::Error>);
impl From<anyhow::Error> for ErrorOption {
    fn from(value: anyhow::Error) -> Self {
        Self(Err(value))
    }
}
impl From<reqwest::Error> for ErrorOption {
    fn from(value: reqwest::Error) -> Self {
        Self(Err(value.into()))
    }
}
impl From<url::ParseError> for ErrorOption {
    fn from(value: url::ParseError) -> Self {
        Self(Err(value.into()))
    }
}
impl From<StatusCode> for ErrorOption {
    fn from(value: StatusCode) -> Self {
        Self(Ok(value))
    }
}

impl From<ErrorOption> for StatusCode {
    fn from(value: ErrorOption) -> Self {
        match value.0 {
            Ok(status) => status,
            Err(err) => {
                error!("{err:?}");
                Self::INTERNAL_SERVER_ERROR
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn error_option_from_status_code_ok() {
        let status = StatusCode::OK;
        let error_option = ErrorOption::from(status);
        let result: StatusCode = error_option.into();
        assert_eq!(result, StatusCode::OK);
    }

    #[test]
    fn error_option_from_status_code_not_found() {
        let status = StatusCode::NOT_FOUND;
        let error_option = ErrorOption::from(status);
        let result: StatusCode = error_option.into();
        assert_eq!(result, StatusCode::NOT_FOUND);
    }

    #[test]
    fn error_option_from_status_code_internal_server_error() {
        let status = StatusCode::INTERNAL_SERVER_ERROR;
        let error_option = ErrorOption::from(status);
        let result: StatusCode = error_option.into();
        assert_eq!(result, StatusCode::INTERNAL_SERVER_ERROR);
    }

    #[test]
    fn error_option_from_anyhow_error_becomes_internal_server_error() {
        let err = anyhow::anyhow!("something went wrong");
        let error_option = ErrorOption::from(err);
        let result: StatusCode = error_option.into();
        assert_eq!(result, StatusCode::INTERNAL_SERVER_ERROR);
    }

    #[test]
    fn error_option_from_url_parse_error_becomes_internal_server_error() {
        let err = url::Url::parse("not a valid url").unwrap_err();
        let error_option = ErrorOption::from(err);
        let result: StatusCode = error_option.into();
        assert_eq!(result, StatusCode::INTERNAL_SERVER_ERROR);
    }

    #[test]
    fn error_option_debug_format() {
        let status = StatusCode::OK;
        let error_option = ErrorOption::from(status);
        let debug_str = format!("{:?}", error_option);
        assert!(debug_str.contains("ErrorOption"));
    }

    #[test]
    fn status_code_passthrough_for_various_codes() {
        let codes = vec![
            StatusCode::OK,
            StatusCode::CREATED,
            StatusCode::BAD_REQUEST,
            StatusCode::UNAUTHORIZED,
            StatusCode::FORBIDDEN,
            StatusCode::NOT_FOUND,
            StatusCode::INTERNAL_SERVER_ERROR,
            StatusCode::SERVICE_UNAVAILABLE,
        ];
        for code in codes {
            let error_option = ErrorOption::from(code);
            let result: StatusCode = error_option.into();
            assert_eq!(result, code);
        }
    }
}
