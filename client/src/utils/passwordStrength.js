/**
 * Evaluates password strength against standard strong-password criteria:
 * - Minimum 8 characters
 * - At least one uppercase letter (A-Z)
 * - At least one lowercase letter (a-z)
 * - At least one number (0-9)
 * - At least one special character
 */
export function evaluatePasswordStrength(password = '') {
  const value = String(password);

  const checks = [
    {
      key: 'minLength',
      label: 'At least 8 characters',
      passed: value.length >= 8,
    },
    {
      key: 'hasUpper',
      label: 'One uppercase letter (A-Z)',
      passed: /[A-Z]/.test(value),
    },
    {
      key: 'hasLower',
      label: 'One lowercase letter (a-z)',
      passed: /[a-z]/.test(value),
    },
    {
      key: 'hasNumber',
      label: 'One number (0-9)',
      passed: /[0-9]/.test(value),
    },
    {
      key: 'hasSpecial',
      label: 'One special character (!@#$...)',
      passed: /[^A-Za-z0-9]/.test(value),
    },
  ];

  const score = checks.filter((item) => item.passed).length;
  const isStrong = score === checks.length;

  let label = 'Weak';
  let level = 1;
  if (score === 5) {
    label = 'Strong';
    level = 4;
  } else if (score === 4) {
    label = 'Good';
    level = 3;
  } else if (score >= 2) {
    label = 'Fair';
    level = 2;
  }

  return {
    score,
    level,
    label,
    isStrong,
    checks,
  };
}
