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
    const [dropTeam, dropAppTeam] = await Promise.all([
      fetch('https://api.github.com/repos/Headwater-OSS/drop/contributors').then((r) => r.json()),
      fetch('https://api.github.com/repos/Headwater-OSS/drop-app/contributors').then((r) => r.json()),
    ]);

    const teamObj = {};
    for (const user of [...dropTeam, ...dropAppTeam]) {
      if (user.login === 'weblate' || user.type !== 'User') continue;
      if (teamObj[user.login]) {
        teamObj[user.login].contributions += user.contributions;
      } else {
        teamObj[user.login] = user;
      }
    }
    const team = Object.values(teamObj).sort((a, b) => b.contributions - a.contributions);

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
