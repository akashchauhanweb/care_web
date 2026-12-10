// Preset security questions for the first-sign-in recovery setup (D-039). The user
// picks one or writes their own. The answer is hashed server-side (bcrypt), never stored
// in plaintext, and the match is case-insensitive + trimmed.
export const SECURITY_QUESTIONS = [
  "What was the name of your first pet?",
  "What city were you born in?",
  "What was the name of your primary school?",
  "What is your mother's maiden name?",
  "Who is your best friend?",
] as const;

export const CUSTOM_QUESTION = "__custom__";
