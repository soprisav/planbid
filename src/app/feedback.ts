/**
 * Where feedback goes. PlanBid has no analytics, so email is how we hear from users.
 * A mailto link opens the user's own mail app; nothing is sent until they press Send.
 */

export const FEEDBACK_EMAIL = 'contact@planbid.io';

/** A mailto: link with a subject and an optional starter body. */
export function feedbackHref(subject = 'PlanBid feedback', body = ''): string {
  const q = [`subject=${encodeURIComponent(subject)}`];
  if (body) q.push(`body=${encodeURIComponent(body)}`);
  return `mailto:${FEEDBACK_EMAIL}?${q.join('&')}`;
}
