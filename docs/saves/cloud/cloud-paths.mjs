// A cloud root represents one US PSP SAVEDATA folder, never a general file browser.
export const slotName=value=>typeof value==='string'&&/^ULUS10432(?:[0-9]{4}|SYSI)$/i.test(value)?value.toUpperCase():null;
export const savePath=value=>typeof value==='string'&&/^ULUS10432(?:[0-9]{4}|SYSI)\/PERSONA\.SAV$/i.test(value)?value.toUpperCase():null;
