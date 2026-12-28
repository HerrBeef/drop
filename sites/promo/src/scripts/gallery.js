export function openModal(modal, modalImg, src) {
  if (src && modal && modalImg) {
    modalImg.src = src;
    modal.classList.add('open');
    document.body.style.overflow = 'hidden';
    return true;
  }
  return false;
}

export function closeModal(modal) {
  modal?.classList.remove('open');
  if (typeof document !== 'undefined') {
    document.body.style.overflow = '';
  }
}

export function shouldCloseOnBackdropClick(event, modal) {
  return event.target === modal;
}

export function shouldCloseOnKeydown(event) {
  return event.key === 'Escape';
}

export function initGallery() {
  const modal = document.getElementById('gallery-modal');
  const modalImg = document.getElementById('modal-image');
  const closeBtn = document.getElementById('modal-close');

  document.querySelectorAll('.gallery-item img').forEach((img) => {
    img.addEventListener('click', () => {
      openModal(modal, modalImg, img.dataset.modalSrc);
    });
  });

  closeBtn?.addEventListener('click', () => closeModal(modal));
  modal?.addEventListener('click', (e) => {
    if (shouldCloseOnBackdropClick(e, modal)) closeModal(modal);
  });
  document.addEventListener('keydown', (e) => {
    if (shouldCloseOnKeydown(e)) closeModal(modal);
  });
}

if (typeof document !== 'undefined') {
  initGallery();
}
