// Public contact details for this copy of Retrieve. The GitHub repository is
// published under the MIT licence to meet the Transitous usage policy.
export const SOURCE_URL = 'https://github.com/ians57/retrieve';
export const SOURCE_LABEL = 'github.com/ians57/retrieve';
export const LICENSE_URL = `${SOURCE_URL}/blob/main/LICENSE`;
export const DEFAULT_CONTACT_URL = `${SOURCE_URL}/issues`;

export const CONTACT_EMAIL = import.meta.env.VITE_CONTACT_EMAIL?.trim() ?? '';
export const CONTACT_URL = import.meta.env.VITE_CONTACT_URL?.trim() || DEFAULT_CONTACT_URL;
export const CONTACT_LABEL = CONTACT_URL.replace(/^https?:\/\//, '').replace(/\/+$/, '');
