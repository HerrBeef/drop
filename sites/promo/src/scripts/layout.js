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
              <li><a href="https://github.com/HerrBeef/drop">Developers</a></li>
            </ul>
          </div>
          <div>
            <h3>Support</h3>
            <ul>
              <li><a href="https://discord.gg/ACq4qZp4a9">Discord</a></li>
              <li><a href="https://github.com/orgs/Headwater-OSS/discussions">GitHub Discussions</a></li>
            </ul>
          </div>
        </div>
        <div class="footer-bottom">
          <p>&copy; ${year} Headwater. Website licensed under AGPLv3.</p>
          <div class="social-links">
            <a href="https://github.com/Headwater-OSS" target="_blank" rel="noopener" aria-label="GitHub">
              <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path fill-rule="evenodd" d="M10 0C4.477 0 0 4.484 0 10.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 10 4.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.203 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 20 10.017C20 4.484 15.522 0 10 0Z" clip-rule="evenodd"></path>
              </svg>
            </a>
            <a href="https://discord.gg/ACq4qZp4a9" target="_blank" rel="noopener" aria-label="Discord">
              <svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
                <path d="M20.992 20.163c-1.511-.099-2.699-1.349-2.699-2.877 0-.051.001-.102.004-.153l0 .007c-.003-.048-.005-.104-.005-.161 0-1.525 1.19-2.771 2.692-2.862l.008 0c1.509.082 2.701 1.325 2.701 2.847 0 .062-.002.123-.006.184l0-.008c.003.05.005.109.005.168 0 1.523-1.191 2.768-2.693 2.854l-.008 0zM11.026 20.163c-1.511-.099-2.699-1.349-2.699-2.877 0-.051.001-.102.004-.153l0 .007c-.003-.048-.005-.104-.005-.161 0-1.525 1.19-2.771 2.692-2.862l.008 0c1.509.082 2.701 1.325 2.701 2.847 0 .062-.002.123-.006.184l0-.008c.003.05.005.109.005.168 0 1.523-1.191 2.768-2.693 2.854l-.008 0zM26.393 6.465c-1.763-.832-3.811-1.49-5.955-1.871l-.149-.022c-.005-.001-.011-.002-.017-.002-.035 0-.065.019-.081.047l-.043.111c-1.03-.165-2.218-.259-3.428-.259s-2.398.094-3.557.275l-.129.017c-.27-.63-.528-1.142-.813-1.638l-.041-.077c-.017-.029-.048-.047-.083-.047h-.016c-.001 0-.002 0-.003.001-2.293.403-4.342 1.06-6.256 1.957l-.151.064c-.017.007-.031.019-.04.034l-.031.019c-2.854 4.041-4.562 9.069-4.562 14.496 0 .907.048 1.802.141 2.684l.009.11c.003.029.018.053.039.07.021.018.042.028.063.028.032 0 .06-.015.077-.038l.035-.063c.535-.72 1.044-1.536 1.485-2.392l.047-.1c.006-.012.01-.027.01-.043 0-.041-.026-.075-.062-.089l-.001-.001c-.912-.352-1.683-.727-2.417-1.157l-.077-.042c-.029-.017-.048-.048-.048-.083 0-.031.015-.059.038-.076.024-.017.052-.023.08-.016.157.118.315.24.465.364.016.013.037.021.059.021.014 0 .027-.003.038-.008.001 0 .002-.001.003-.001 2.208-1.061 4.8-1.681 7.536-1.681s5.329.62 7.643 1.727l.107.046c.012.006.025.009.04.009.022 0 .043-.008.059-.021.016-.008.029-.02.038-.036l.001-.001c.15-.124.307-.248.466-.365l.023-.018c.038-.046.046-.082.046-.077 0 .035-.019.065-.046.082l-.001.001c-.661.395-1.432.769-2.235 1.078l-.105.036c-.036.014-.062.049-.062.089 0 .016.004.031.011.044l.047.1c.44.856.95 1.672 1.485 2.392l.035.063c.017.023.045.038.077.038.021 0 .042-.01.063-.028.021-.017.036-.041.039-.07l.009-.11c.093-.882.141-1.777.141-2.684 0-5.427-1.708-10.455-4.623-14.534l-.05-.086z"/>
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
