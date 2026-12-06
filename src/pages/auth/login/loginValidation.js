// Maximum password length constant
export const MAX_PASSWORD_LENGTH = 128

const validateSignUpFields = (formData, t) => {
  if (formData.confirmPassword.length > MAX_PASSWORD_LENGTH) {
    return t('auth.errors.passwordMaxLength', { max: MAX_PASSWORD_LENGTH })
  }
  if (formData.password !== formData.confirmPassword) {
    return t('auth.errors.passwordMismatch')
  }
  return null
}

export const validateLoginForm = (formData, isSignUp, t) => {
  if (!formData.email || !formData.password) {
    return t('auth.errors.emailAndPasswordRequired')
  }

  if (!formData.email.includes('@')) {
    return t('auth.errors.invalidEmail')
  }

  if (formData.password.length < 6) {
    return t('auth.errors.passwordMinLength')
  }

  if (formData.password.length > MAX_PASSWORD_LENGTH) {
    return t('auth.errors.passwordMaxLength', { max: MAX_PASSWORD_LENGTH })
  }

  if (isSignUp) {
    return validateSignUpFields(formData, t)
  }

  return null
}
