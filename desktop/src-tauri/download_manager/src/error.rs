use humansize::{BINARY, format_size};
use std::{
    fmt::{Display, Formatter},
    io,
    path::StripPrefixError,
    sync::{Arc, mpsc::SendError},
};

use remote::error::RemoteAccessError;
use serde_with::SerializeDisplay;

#[derive(SerializeDisplay)]
pub enum DownloadManagerError<T> {
    IOError(io::Error),
    SignalError(SendError<T>),
}
impl<T> Display for DownloadManagerError<T> {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            DownloadManagerError::IOError(error) => write!(f, "{error}"),
            DownloadManagerError::SignalError(send_error) => write!(f, "{send_error}"),
        }
    }
}
impl<T> From<SendError<T>> for DownloadManagerError<T> {
    fn from(value: SendError<T>) -> Self {
        DownloadManagerError::SignalError(value)
    }
}
impl<T> From<io::Error> for DownloadManagerError<T> {
    fn from(value: io::Error) -> Self {
        DownloadManagerError::IOError(value)
    }
}

#[derive(Debug, SerializeDisplay)]
pub enum ApplicationError {
    NotInitialized,
    InvalidCommand,
    Download(DownloadError),
}

#[derive(Debug, SerializeDisplay)]
pub enum DownloadError {
    NotInitialized,
    Communication(RemoteAccessError),
    DiskFull(u64, u64),
    #[allow(dead_code)]
    Checksum,
    Lock,
    IoError(Arc<io::Error>),
    Transfer(RemoteAccessError),
}

impl Display for ApplicationError {
    fn fmt(&self, f: &mut Formatter<'_>) -> std::fmt::Result {
        match self {
            ApplicationError::NotInitialized => {
                write!(f, "Download not initalized, did something go wrong?")
            }
            ApplicationError::InvalidCommand => write!(f, "Invalid command state"),
            ApplicationError::Download(error) => write!(f, "{error}"),
        }
    }
}

impl Display for DownloadError {
    fn fmt(&self, f: &mut Formatter<'_>) -> std::fmt::Result {
        match self {
            DownloadError::NotInitialized => {
                write!(f, "Download not initalized, did something go wrong?")
            }
            DownloadError::DiskFull(required, available) => write!(
                f,
                "Game requires {}, {} remaining left on disk.",
                format_size(*required, BINARY),
                format_size(*available, BINARY),
            ),
            DownloadError::Communication(error) => write!(f, "{error}"),
            DownloadError::Lock => write!(
                f,
                "failed to acquire lock. Something has gone very wrong internally. Please restart the application"
            ),
            DownloadError::Checksum => {
                write!(f, "checksum failed to validate for download")
            }
            DownloadError::IoError(error) => write!(f, "io error: {error}"),
            DownloadError::Transfer(error) => {
                write!(f, "Download failed with error {error:?}")
            }
        }
    }
}

impl From<DownloadError> for ApplicationError {
    fn from(value: DownloadError) -> Self {
        ApplicationError::Download(value)
    }
}

impl From<io::Error> for DownloadError {
    fn from(value: io::Error) -> Self {
        DownloadError::IoError(Arc::new(value))
    }
}

impl From<RemoteAccessError> for DownloadError {
    fn from(value: RemoteAccessError) -> Self {
        DownloadError::Communication(value)
    }
}

impl From<StripPrefixError> for DownloadError {
    fn from(value: StripPrefixError) -> Self {
        DownloadError::IoError(Arc::new(io::Error::other(value)))
    }
}
