import '../styles/global.css';

const base = import.meta.env.BASE_URL;

const logoSvg = `
  <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M12 2L3 15H7.5L12 7L16.5 15H21L12 2Z" fill="#60a5fa"></path>
    <path d="M6 18C6 18 8 16 10 16C11 16 11.5 17 12 17C12.5 17 13 16 14 16C16 16 18 18 18 18" stroke="#60a5fa" stroke-width="2" stroke-linecap="round"></path>
    <path d="M12 18V22" stroke="#60a5fa" stroke-width="2" stroke-linecap="round"></path>
  </svg>
`;

export function renderNavbar(currentPath) {
  const isActive = (path) => currentPath.startsWith(path) ? 'aria-current="page"' : '';

  return `
    <header class="navbar">
      <div class="container">
        <div class="navbar-inner">
          <a href="${base}" class="navbar-logo" aria-label="Headwater home">
            ${logoSvg}
            <span>Headwater</span>
          </a>
          <button class="navbar-toggle" aria-label="Toggle menu" aria-expanded="false">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <line x1="3" y1="6" x2="21" y2="6"></line>
              <line x1="3" y1="12" x2="21" y2="12"></line>
              <line x1="3" y1="18" x2="21" y2="18"></line>
            </svg>
          </button>
          <nav>
            <ul class="navbar-links">
              <li><a href="${base}about/" ${isActive(`${base}about`)}>About</a></li>
              <li><a href="${base}gallery/" ${isActive(`${base}gallery`)}>Gallery</a></li>
              <li><a href="${base}download/" ${isActive(`${base}download`)}>Download</a></li>
            </ul>
          </nav>
        </div>
      </div>
    </header>
  `;
}

export function renderFooter() {
  const year = new Date().getFullYear();

  return `
    <footer class="footer">
      <div class="container">
        <div class="footer-grid">
          <div>
            <a href="${base}" class="navbar-logo" style="margin-bottom: 1rem;">
              ${logoSvg}
              <span>Headwater</span>
            </a>
          </div>
          <div>
            <h3>Project</h3>
            <ul>
              <li><a href="${base}about/">About</a></li>
            </ul>
          </div>
          <div>
            <h3>Documentation</h3>
            <ul>
              <li><a href="${base}docs">Self-hosters</a></li>
              <li><a href="https://github.com/HerrBeef/headwater">Developers</a></li>
            </ul>
          </div>
          <div>
            <h3>Support</h3>
            <ul>
              <li><a href="https://github.com/HerrBeef/headwater/issues">GitHub Issues</a></li>
            </ul>
          </div>
        </div>
        <div class="footer-bottom">
          <p>&copy; ${year} Headwater. Website licensed under AGPLv3.</p>
          <div class="social-links">
            <a href="https://github.com/HerrBeef/headwater" target="_blank" rel="noopener" aria-label="GitHub">
              <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path fill-rule="evenodd" d="M10 0C4.477 0 0 4.484 0 10.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 10 4.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.203 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 20 10.017C20 4.484 15.522 0 10 0Z" clip-rule="evenodd"></path>
              </svg>
            </a>
          </div>
        </div>
      </div>
    </footer>
  `;
}

export function initNavbar() {
  const toggle = document.querySelector('.navbar-toggle');
  const links = document.querySelector('.navbar-links');
  toggle?.addEventListener('click', () => {
    const expanded = toggle.getAttribute('aria-expanded') === 'true';
    toggle.setAttribute('aria-expanded', String(!expanded));
    links?.classList.toggle('open');
  });
}

export function initLayout() {
  const path = window.location.pathname;
  const headerEl = document.getElementById('site-header');
  const footerEl = document.getElementById('site-footer');
  if (headerEl) headerEl.innerHTML = renderNavbar(path);
  if (footerEl) footerEl.innerHTML = renderFooter();
  initNavbar();
}
