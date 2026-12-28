export const team = [
  {
    login: 'HerrBeef',
    avatar_url: 'https://github.com/HerrBeef.png',
    contributions: 0,
    role: 'Maintainer',
  },
];

export function renderTeam(team, list) {
  list.innerHTML = team
    .map(
      (member) => `
      <li>
        <a href="https://github.com/${member.login}" target="_blank" rel="noopener" class="team-member">
          <img src="${member.avatar_url}" alt="" loading="lazy" />
          <div>
            <h3>${member.login}</h3>
            <p>${member.role}</p>
          </div>
        </a>
      </li>
    `,
    )
    .join('');
}

export function renderTeamHTML(team) {
  return team
    .map(
      (member) => `
      <li>
        <a href="https://github.com/${member.login}" target="_blank" rel="noopener" class="team-member">
          <img src="${member.avatar_url}" alt="" loading="lazy" />
          <div>
            <h3>${member.login}</h3>
            <p>${member.role}</p>
          </div>
        </a>
      </li>
    `,
    )
    .join('');
}

function loadTeam() {
  const list = document.getElementById('team-list');
  if (!list) return;
  renderTeam(team, list);
}

if (typeof document !== 'undefined') {
  loadTeam();
}
