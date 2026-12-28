const releaseRepos = ['HerrBeef/headwater'];

export const platforms = {
  Windows: {
    name: 'Windows',
    description: 'A setup executable to install the Headwater Desktop Client on your Windows system.',
    icon: 'M13.1458647,7289.43426 C13.1508772,7291.43316 13.1568922,7294.82929 13.1619048,7297.46884 C16.7759398,7297.95757 20.3899749,7298.4613 23.997995,7299 C23.997995,7295.84873 24.002005,7292.71146 23.997995,7289.71311 C20.3809524,7289.71311 16.7649123,7289.43426 13.1458647,7289.43426 M4,7289.43526 L4,7296.22153 C6.72581454,7296.58933 9.45162907,7296.94113 12.1724311,7297.34291 C12.1774436,7294.71736 12.1704261,7292.0908 12.1704261,7289.46524 C9.44661654,7289.47024 6.72380952,7289.42627 4,7289.43526 M4,7281.84344 L4,7288.61071 C6.72581454,7288.61771 9.45162907,7288.57673 12.1774436,7288.57973 C12.1754386,7285.96017 12.1754386,7283.34361 12.1724311,7280.72405 C9.44461153,7281.06486 6.71679198,7281.42567 4,7281.84344 M24,7288.47179 C20.3879699,7288.48578 16.7759398,7288.54075 13.1619048,7288.55175 C13.1598997,7285.88921 13.1598997,7283.22967 13.1619048,7280.56914 C16.7689223,7280.01844 20.3839599,7279.50072 23.997995,7279 C24,7282.15826 23.997995,7285.31353 24,7288.47179',
    files: { x64: '_x64-setup.exe' },
  },
  Linux: {
    name: 'Linux',
    description: 'A .deb file that can be installed on Debian-based systems, or repackaged to another distro. Other Linux downloads are available on the GitHub releases page.',
    icon: 'M274.659,244.888c-8.944-3.663-12.77-8.524-12.4-15.777c0.381-8.466-4.422-14.667-6.703-17.117c1.378-5.264,5.405-23.474,0.004-39.291c-5.804-16.93-23.524-42.787-41.808-68.204c-7.485-10.438-7.839-21.784-8.248-34.922c-0.392-12.531-0.834-26.735-7.822-42.525C190.084,9.859,174.838,0,155.851,0c-11.295,0-22.889,3.53-31.811,9.684c-18.27,12.609-15.855,40.1-14.257,58.291c0.219,2.491,0.425,4.844,0.545,6.853c1.064,17.816,0.096,27.206-1.17,30.06c-0.819,1.865-4.851,7.173-9.118,12.793c-4.413,5.812-9.416,12.4-13.517,18.539c-4.893,7.387-8.843,18.678-12.663,29.597c-2.795,7.99-5.435,15.537-8.005,20.047c-4.871,8.676-3.659,16.766-2.647,20.505c-1.844,1.281-4.508,3.803-6.757,8.557c-2.718,5.8-8.233,8.917-19.701,11.122c-5.27,1.078-8.904,3.294-10.804,6.586c-2.765,4.791-1.259,10.811,0.115,14.925c2.03,6.048,0.765,9.876-1.535,16.826c-0.53,1.604-1.131,3.42-1.74,5.423c-0.959,3.161-0.613,6.035,1.026,8.542c4.331,6.621,16.969,8.956,29.979,10.492c7.768,0.922,16.27,4.029,24.493,7.035c8.057,2.944,16.388,5.989,23.961,6.913c1.151,0.145,2.291,0.218,3.39,0.218c11.434,0,16.6-7.587,18.238-10.704c4.107-0.838,18.272-3.522,32.871-3.882c14.576-0.416,28.679,2.462,32.674,3.357c1.256,2.404,4.567,7.895,9.845,10.724c2.901,1.586,6.938,2.495,11.073,2.495c0.001,0,0,0,0.001,0c4.416,0,12.817-1.044,19.466-8.039c6.632-7.028,23.202-16,35.302-22.551c2.7-1.462,5.226-2.83,7.441-4.065c6.797-3.768,10.506-9.152,10.175-14.771C282.445,250.905,279.356,246.811,274.659,244.888z',
    files: { x64: '_amd64.deb', ARM64: '_arm64.deb' },
  },
  macOS: {
    name: 'macOS',
    description: 'A self-signed .dmg to install on your macOS system.',
    icon: 'M57.5708873,7282.19296 C58.2999598,7281.34797 58.7914012,7280.17098 58.6569121,7279 C57.6062792,7279.04 56.3352055,7279.67099 55.5818643,7280.51498 C54.905374,7281.26397 54.3148354,7282.46095 54.4735932,7283.60894 C55.6455696,7283.69593 56.8418148,7283.03894 57.5708873,7282.19296 M60.1989864,7289.62485 C60.2283111,7292.65181 62.9696641,7293.65879 63,7293.67179 C62.9777537,7293.74279 62.562152,7295.10677 61.5560117,7296.51675 C60.6853718,7297.73474 59.7823735,7298.94772 58.3596204,7298.97372 C56.9621472,7298.99872 56.5121648,7298.17973 54.9134635,7298.17973 C53.3157735,7298.17973 52.8162425,7298.94772 51.4935978,7298.99872 C50.1203933,7299.04772 49.0738052,7297.68074 48.197098,7296.46676 C46.4032359,7293.98379 45.0330649,7289.44985 46.8734421,7286.3899 C47.7875635,7284.87092 49.4206455,7283.90793 51.1942837,7283.88393 C52.5422083,7283.85893 53.8153044,7284.75292 54.6394294,7284.75292 C55.4635543,7284.75292 57.0106846,7283.67793 58.6366882,7283.83593 C59.3172232,7283.86293 61.2283842,7284.09893 62.4549652,7285.8199 C62.355868,7285.8789 60.1747177,7287.09489 60.1989864,7289.62485',
    files: { x64: '_x64.dmg', ARM64: '_aarch64.dmg' },
  },
};

export const allFiles = Object.values(platforms).flatMap((p) => Object.values(p.files));

export function filterReleases(lists) {
  return lists
    .flat()
    .filter(
      (release) =>
        !release.prerelease &&
        release.assets.some((asset) => allFiles.some((file) => asset.name.endsWith(file))),
    );
}

let releases = [];
let selectedRelease = null;

async function loadReleases() {
  const content = document.getElementById('download-content');
  if (!content) return;

  try {
    const cached = localStorage.getItem('releases');
    if (cached) {
      const cachedData = JSON.parse(cached);
      if (cachedData.created + 1000 * 60 * 60 > Date.now()) {
        releases = cachedData.releases;
        if (releases.length > 0) {
          selectedRelease = releases[0];
          render();
          return;
        }
      }
    }
  } catch {}

  try {
    const lists = await Promise.all(
      releaseRepos.map(async (repo) => {
        const response = await fetch(`https://api.github.com/repos/${repo}/releases`);
        if (!response.ok) throw new Error(`GitHub returned ${response.status}`);
        return await response.json();
      }),
    );

    releases = filterReleases(lists);

    try {
      localStorage.setItem('releases', JSON.stringify({ releases, created: Date.now() }));
    } catch {}

    if (releases.length > 0) {
      selectedRelease = releases[0];
      render();
    } else {
      showError(content);
    }
  } catch {
    showError(content);
  }
}

function showError(content) {
  content.innerHTML = `
    <p class="error-message">
      Couldn't load the releases from GitHub.
      <a href="https://github.com/HerrBeef/headwater/releases/latest">Open the GitHub releases page &rarr;</a>
    </p>
  `;
}

function render() {
  if (!selectedRelease) return;

  const content = document.getElementById('download-content');
  const cards = document.getElementById('download-cards');
  const selector = document.getElementById('version-selector');
  const select = document.getElementById('version-select');
  const releasesLink = document.getElementById('releases-link');
  const githubLink = document.getElementById('github-releases-link');

  if (!content || !cards || !selector || !select || !releasesLink || !githubLink) return;

  content.style.display = 'none';
  selector.style.display = 'flex';
  cards.style.display = 'grid';
  releasesLink.style.display = 'flex';

  select.innerHTML = releases
    .map((r) => `<option value="${r.tag_name}" ${r === selectedRelease ? 'selected' : ''}>${r.tag_name}</option>`)
    .join('');

  githubLink.href = selectedRelease.html_url;

  cards.innerHTML = Object.entries(platforms)
    .map(([key, platform]) => {
      const downloadButtons = Object.entries(platform.files)
        .map(([arch, suffix]) => {
          const asset = selectedRelease.assets.find((a) => a.name.endsWith(suffix));
          return asset
            ? `<a href="${asset.browser_download_url}" class="btn btn-outline">Download ${arch} &rarr;</a>`
            : '';
        })
        .join('');

      return `
        <div class="card">
          <div style="display: flex; align-items: center; gap: 1rem; margin-bottom: 1rem;">
            <svg viewBox="0 0 24 24" fill="currentColor" style="width: 2.5rem; height: 2.5rem; color: var(--text-muted); flex-shrink: 0;" aria-hidden="true">
              <path d="${platform.icon}"></path>
            </svg>
            <h3 style="margin: 0;">${platform.name}</h3>
          </div>
          <p>${platform.description}</p>
          <div class="card-actions">${downloadButtons}</div>
        </div>
      `;
    })
    .join('');
}

if (typeof document !== 'undefined') {
  document.getElementById('version-select')?.addEventListener('change', (e) => {
    const tag = e.target.value;
    selectedRelease = releases.find((r) => r.tag_name === tag) ?? null;
    render();
  });

  loadReleases();
}
