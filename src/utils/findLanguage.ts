import aliasesJson from '../data/aliases_raw.json';

export const findLanguage = (language: string): boolean => {
  const search = language.toLowerCase();
  return aliasesJson.aliases.some(alias => alias === search);
};
