export const roles = { CONTRACTOR: 'Contractor', ENGINEER: 'Engineer', PROJECT_MANAGER: 'Project manager', ADMIN: 'Administrator' };

const sections = {
  packages: { title: 'Assigned packages', roles: Object.keys(roles) },
  rfis: { title: 'My RFIs', roles: ['CONTRACTOR'] },
  inspections: { title: 'Inspections', roles: ['ENGINEER'] },
  progress: { title: 'Layer progress', roles: ['PROJECT_MANAGER','ENGINEER','ADMIN'] },
  users: { title: 'User directory', roles: ['ADMIN'] }
};

export function navigation(role) {
  return Object.entries(sections).filter(([, section]) => section.roles.includes(role))
    .map(([key, section]) => ({ key, title: section.title }));
}
