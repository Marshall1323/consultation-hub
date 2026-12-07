import { consultationLanguages } from '../consultation-languages';
import type { Translate } from './workspace';

export const localized = (t: Translate, value: { name: string; nameEn: string }) => t(value.name, value.nameEn);

export const consultationLanguageLabels = (t: Translate, codes: string[]) =>
  consultationLanguages.filter(([code]) => codes.includes(code)).map(([, uk, en]) => t(uk, en));
