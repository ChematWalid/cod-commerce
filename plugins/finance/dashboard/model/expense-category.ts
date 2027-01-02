import { EXPENSE_CATEGORIES, type ExpenseCategory } from '@cod/shared';

export const categoryLabelOf = (category: ExpenseCategory, language: string): string =>
  EXPENSE_CATEGORIES.find(({ key }) => key === category)?.label[language.startsWith('ar') ? 'ar' : 'en'] ?? category;
