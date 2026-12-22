const descriptionOverride = {
  DecDuck: 'Lead Maintainer',
  quexeky: 'Maintainer',
};

async function loadTeam() {
  const list = document.getElementById('team-list');
  if (!list) return;

  try {
    const cached = localStorage.getItem('team');
    if (cached) {
      const cachedData = JSON.parse(cached);
      if (cachedData.created + 1000 * 60 * 60 * 24 > Date.now()) {
        renderTeam(cachedData.team, list);
        return;
      }
    }
  } catch {}

  try {
    const contributors = await fetch(
      'https://api.github.com/repos/HerrBeef/drop/contributors',
    ).then((r) => r.json());

    const team = contributors
      .filter((user) => user.login !== 'weblate' && user.type === 'User')
      .sort((a, b) => b.contributions - a.contributions);

    try {
      localStorage.setItem('team', JSON.stringify({ team, created: Date.now() }));
    } catch {}

    renderTeam(team, list);
  } catch {
    list.innerHTML = '<li class="text-muted text-sm">Could not load team members.</li>';
  }
}

function renderTeam(team, list) {
  list.innerHTML = team
    .map(
      (member) => `
      <li>
        <a href="https://github.com/${member.login}" target="_blank" rel="noopener" class="team-member">
          <img src="${member.avatar_url}" alt="" loading="lazy" />
          <div>
            <h3>${member.login}</h3>
            <p>${descriptionOverride[member.login] ?? 'Contributor'}</p>
            <p class="contributions">${member.contributions} contribution(s)</p>
          </div>
        </a>
      </li>
    `,
    )
    .join('');
}

loadTeam();
