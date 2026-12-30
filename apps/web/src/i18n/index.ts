import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import pl from './locales/pl.json';

export const resources = {
  pl: {
    translation: pl,
  },
} as const;

void i18n.use(initReactI18next).init({
  resources,
  lng: 'pl',
  fallbackLng: 'pl',
  defaultNS: 'translation',
  interpolation: {
    escapeValue: false,
  },
});

export { i18n };
export default i18n;
