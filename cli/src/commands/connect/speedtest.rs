use rand::{RngCore, SeedableRng, rng, rngs::StdRng};
use tokio::io::AsyncRead;

#[derive(Clone, Debug)]
pub struct Speedtest<F: Fn(f32)> {
    core: rand::rngs::StdRng,
    to_write: usize,
    callback: Box<F>,
}
pub const SPEEDTEST_BYTES: usize = 64 * 1024 * 1024;
pub const SPEEDTEST_PATH: &str = "speedtest";

impl<F: Fn(f32)> AsyncRead for Speedtest<F> {
    fn poll_read(
        self: std::pin::Pin<&mut Self>,
        _cx: &mut std::task::Context<'_>,
        buf: &mut tokio::io::ReadBuf<'_>,
    ) -> std::task::Poll<std::io::Result<()>> {
        let mut s = self;
        let to_write = buf.remaining().min(s.to_write);

        let filled = {
            let fill_slice = buf.initialize_unfilled_to(to_write);
            s.core.fill_bytes(fill_slice);
            fill_slice.len()
        };
        s.to_write = s.to_write.saturating_sub(filled);
        (s.callback)((1f32 - (s.to_write as f32 / SPEEDTEST_BYTES as f32)) * 100f32);
        buf.advance(filled);
        std::task::Poll::Ready(Ok(()))
    }
}
impl<F: Fn(f32)> Speedtest<F> {
    pub fn new(callback: F) -> Self {
        Self {
            core: StdRng::from_rng(&mut rng()),
            to_write: SPEEDTEST_BYTES,
            callback: Box::new(callback),
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    use std::pin::pin;
    use std::task::{Context, Poll};
    use tokio::io::ReadBuf;

    #[test]
    fn speedtest_constants() {
        assert_eq!(SPEEDTEST_BYTES, 64 * 1024 * 1024);
        assert_eq!(SPEEDTEST_PATH, "speedtest");
    }

    #[test]
    fn speedtest_new_starts_with_full_byte_count() {
        let speedtest = Speedtest::new(|_| {});
        assert_eq!(speedtest.to_write, SPEEDTEST_BYTES);
    }

    #[tokio::test]
    async fn speedtest_poll_read_fills_buffer() {
        let speedtest = Speedtest::new(|_| {});
        let mut buf = [0u8; 4096];
        let mut read_buf = ReadBuf::new(&mut buf);

        let mut st = pin!(speedtest);
        let waker = std::task::Waker::noop();
        let mut cx = Context::from_waker(waker);

        let result = st.as_mut().poll_read(&mut cx, &mut read_buf);
        assert!(matches!(result, Poll::Ready(Ok(()))));
        assert_eq!(read_buf.filled().len(), 4096);
    }

    #[tokio::test]
    async fn speedtest_poll_read_decrements_to_write() {
        let speedtest = Speedtest::new(|_| {});
        let mut buf = [0u8; 4096];
        let mut read_buf = ReadBuf::new(&mut buf);

        let mut st = pin!(speedtest);
        let waker = std::task::Waker::noop();
        let mut cx = Context::from_waker(waker);

        let _ = st.as_mut().poll_read(&mut cx, &mut read_buf);
        assert_eq!(st.to_write, SPEEDTEST_BYTES - 4096);
    }

    #[tokio::test]
    async fn speedtest_progress_callback_invoked() {
        let call_count = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let cc = call_count.clone();
        let speedtest = Speedtest::new(move |_progress| {
            cc.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
        });

        let mut buf = [0u8; 8192];
        let mut read_buf = ReadBuf::new(&mut buf);
        let mut st = pin!(speedtest);
        let waker = std::task::Waker::noop();
        let mut cx = Context::from_waker(waker);

        let _ = st.as_mut().poll_read(&mut cx, &mut read_buf);
        assert_eq!(call_count.load(std::sync::atomic::Ordering::SeqCst), 1);
    }

    #[tokio::test]
    async fn speedtest_progress_callback_reports_percentage() {
        let progress_value = std::sync::Arc::new(std::sync::atomic::AtomicU32::new(0));
        let pv = progress_value.clone();
        let speedtest = Speedtest::new(move |progress| {
            pv.store(progress.to_bits(), std::sync::atomic::Ordering::SeqCst);
        });

        let mut buf = [0u8; 4096];
        let mut read_buf = ReadBuf::new(&mut buf);
        let mut st = pin!(speedtest);
        let waker = std::task::Waker::noop();
        let mut cx = Context::from_waker(waker);

        let _ = st.as_mut().poll_read(&mut cx, &mut read_buf);
        let bits = progress_value.load(std::sync::atomic::Ordering::SeqCst);
        let progress = f32::from_bits(bits);
        // After reading 4096 of 64MB, progress should be very small but positive
        assert!(progress > 0.0);
        assert!(progress < 1.0);
    }

    #[tokio::test]
    async fn speedtest_reads_random_nonzero_data() {
        let speedtest = Speedtest::new(|_| {});
        let mut buf = [0u8; 4096];
        let mut read_buf = ReadBuf::new(&mut buf);

        let mut st = pin!(speedtest);
        let waker = std::task::Waker::noop();
        let mut cx = Context::from_waker(waker);

        let _ = st.as_mut().poll_read(&mut cx, &mut read_buf);
        // Random data should not be all zeros
        let filled = read_buf.filled();
        assert!(filled.iter().any(|&b| b != 0));
    }

    #[tokio::test]
    async fn speedtest_partial_read_when_buffer_smaller_than_remaining() {
        let speedtest = Speedtest::new(|_| {});
        let mut buf = [0u8; 100];
        let mut read_buf = ReadBuf::new(&mut buf);

        let mut st = pin!(speedtest);
        let waker = std::task::Waker::noop();
        let mut cx = Context::from_waker(waker);

        let result = st.as_mut().poll_read(&mut cx, &mut read_buf);
        assert!(matches!(result, Poll::Ready(Ok(()))));
        assert_eq!(read_buf.filled().len(), 100);
        assert_eq!(st.to_write, SPEEDTEST_BYTES - 100);
    }

    #[tokio::test]
    async fn speedtest_saturating_sub_at_end_of_stream() {
        let mut speedtest = Speedtest::new(|_| {});
        speedtest.to_write = 50;

        let mut buf = [0u8; 4096];
        let mut read_buf = ReadBuf::new(&mut buf);
        let mut st = pin!(speedtest);
        let waker = std::task::Waker::noop();
        let mut cx = Context::from_waker(waker);

        // First read gets only 50 bytes (limited by to_write)
        let result = st.as_mut().poll_read(&mut cx, &mut read_buf);
        assert!(matches!(result, Poll::Ready(Ok(()))));
        assert_eq!(read_buf.filled().len(), 50);
        assert_eq!(st.to_write, 0);

        // Second read gets 0 bytes (EOF) - saturating_sub prevents underflow
        let mut buf2 = [0u8; 4096];
        let mut read_buf2 = ReadBuf::new(&mut buf2);
        let result2 = st.as_mut().poll_read(&mut cx, &mut read_buf2);
        assert!(matches!(result2, Poll::Ready(Ok(()))));
        assert_eq!(read_buf2.filled().len(), 0);
        assert_eq!(st.to_write, 0);
    }
}
