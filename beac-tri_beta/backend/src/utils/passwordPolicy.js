import { z } from 'zod';

/**
 * Politique de mot de passe (création / changement) :
 * ≥ 10 caractères, avec minuscule, majuscule, chiffre et caractère spécial.
 * La validation n'est PAS appliquée à la connexion (on ne re-teste pas les
 * mots de passe existants) mais uniquement à la définition d'un mot de passe.
 */
export const PASSWORD_MIN = 10;

export function passwordIssues(pw) {
  const issues = [];
  if (!pw || pw.length < PASSWORD_MIN) issues.push(`au moins ${PASSWORD_MIN} caractères`);
  if (!/[a-z]/.test(pw || '')) issues.push('une minuscule');
  if (!/[A-Z]/.test(pw || '')) issues.push('une majuscule');
  if (!/[0-9]/.test(pw || '')) issues.push('un chiffre');
  if (!/[^A-Za-z0-9]/.test(pw || '')) issues.push('un caractère spécial');
  return issues;
}

export const strongPassword = z.string().superRefine((pw, ctx) => {
  const issues = passwordIssues(pw);
  if (issues.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Mot de passe trop faible : il manque ${issues.join(', ')}.` });
  }
});
