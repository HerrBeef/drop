use database::borrow_db_checked;
use http::{Response, header::CONTENT_TYPE, response::Builder as ResponseBuilder};
use log::{debug, warn};
use tauri::UriSchemeResponder;

use crate::{
    error::{CacheError, RemoteAccessError},
    requests::generate_url,
    utils::{DROP_CLIENT_ASYNC, app_is_offline},
};

use super::{
    auth::generate_authorization_header,
    cache::{ObjectCache, cache_object, get_cached_object},
};

pub async fn fetch_object_wrapper(request: http::Request<Vec<u8>>, responder: UriSchemeResponder) {
    let object_id = request.uri().path().trim_start_matches('/');
    match fetch_object_by_id(object_id).await {
        Ok(r) => responder.respond(r),
        Err(e) => {
            warn!("Cache error: {e}");
            responder.respond(
                Response::builder()
                    .status(500)
                    .body(Vec::new())
                    .expect("Failed to build error response"),
            );
        }
    };
}

fn cached_or_error(
    cache_result: Result<ObjectCache, RemoteAccessError>,
) -> Result<Response<Vec<u8>>, CacheError> {
    cache_result.map_err(CacheError::Remote)?.try_into()
}

fn remote_or_cached(
    cache_result: Result<ObjectCache, RemoteAccessError>,
    remote_error: RemoteAccessError,
) -> Result<Response<Vec<u8>>, CacheError> {
    match cache_result {
        Ok(cache_result) => cache_result.try_into(),
        Err(cache_error) => {
            debug!("No cached object available: {cache_error}");
            Err(CacheError::Remote(remote_error))
        }
    }
}

pub async fn fetch_object_by_id(object_id: &str) -> Result<Response<Vec<u8>>, CacheError> {
    let cache_result = get_cached_object::<ObjectCache>(object_id);
    if let Ok(cache_result) = &cache_result
        && !cache_result.has_expired()
    {
        return cache_result.try_into();
    }

    if app_is_offline().await || borrow_db_checked().auth.is_none() {
        return cached_or_error(cache_result);
    }

    let url = match generate_url(&["/api/v1/client/object", object_id], &[]) {
        Ok(url) => url,
        Err(error) => return remote_or_cached(cache_result, error),
    };
    let header = generate_authorization_header();
    let response = DROP_CLIENT_ASYNC
        .get(url)
        .header("Authorization", header)
        .send()
        .await;

    match response {
        Ok(response) if response.status().is_success() => {
            let content_type = response.headers().get(CONTENT_TYPE).cloned();
            let data = match response.bytes().await {
                Ok(data) => data.to_vec(),
                Err(error) => {
                    return remote_or_cached(cache_result, error.into());
                }
            };
            let mut response_builder = ResponseBuilder::new();
            if let Some(content_type) = content_type {
                response_builder = response_builder.header(CONTENT_TYPE, content_type);
            }
            let response = response_builder
                .body(data)
                .map_err(CacheError::ConstructionError)?;
            let object_cache: ObjectCache = match response.clone().try_into() {
                Ok(object_cache) => object_cache,
                Err(error) => {
                    return remote_or_cached(
                        cache_result,
                        RemoteAccessError::UnparseableResponse(error.to_string()),
                    );
                }
            };
            if let Err(error) = cache_object(object_id, &object_cache) {
                warn!("Failed to cache object {object_id}: {error}");
            }
            Ok(response)
        }
        Ok(response) => remote_or_cached(
            cache_result,
            RemoteAccessError::UnparseableResponse(format!(
                "Object request returned {}",
                response.status()
            )),
        ),
        Err(error) => {
            debug!("Object fetch failed with error {error}. Attempting to use cache");
            remote_or_cached(cache_result, error.into())
        }
    }
}
