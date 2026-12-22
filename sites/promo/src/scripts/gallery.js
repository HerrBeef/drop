const modal = document.getElementById('gallery-modal');
const modalImg = document.getElementById('modal-image');
const closeBtn = document.getElementById('modal-close');

document.querySelectorAll('.gallery-item img').forEach((img) => {
  img.addEventListener('click', () => {
    const src = img.dataset.modalSrc;
    if (src && modal && modalImg) {
      modalImg.src = src;
      modal.classList.add('open');
      document.body.style.overflow = 'hidden';
    }
  });
});

function closeModal() {
  modal?.classList.remove('open');
  document.body.style.overflow = '';
}

closeBtn?.addEventListener('click', closeModal);
modal?.addEventListener('click', (e) => {
  if (e.target === modal) closeModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeModal();
});
