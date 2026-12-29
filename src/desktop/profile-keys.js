export const desktopProfileKey = 'TerryPet.desktop.profile.v1';
export const rosterKey = 'TerryPet.desktop.roster.v1';
export const profileKey = id => id === 'main' ? desktopProfileKey : `${desktopProfileKey}.${id}`;
