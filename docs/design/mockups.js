// Mockup helpers: a theme switcher (dark, light, system) and toggles for switches, radios and
// the floating button menu, so reviewers can try the states. Not used by the extension.
document.querySelectorAll('[data-set-theme]').forEach((button) => {
  button.addEventListener('click', () => {
    document.documentElement.dataset.theme = button.dataset.setTheme
    document.querySelectorAll('[data-set-theme]').forEach((other) => {
      if (!other.hasAttribute('role')) {
        other.setAttribute('aria-pressed', String(other === button))
      }
    })
  })
})

document
  .querySelectorAll('[role="switch"], [role="menuitemcheckbox"]')
  .forEach((control) => {
    control.addEventListener('click', () => {
      const on = control.getAttribute('aria-checked') !== 'true'
      control.setAttribute('aria-checked', String(on))
    })
  })

document.querySelectorAll('[role="radio"]').forEach((control) => {
  control.addEventListener('click', () => {
    const group = control.closest('[role="radiogroup"]')
    group.querySelectorAll('[role="radio"]').forEach((other) => {
      other.setAttribute('aria-checked', String(other === control))
    })
  })
})

document.querySelectorAll('[aria-controls]').forEach((trigger) => {
  const target = document.getElementById(trigger.getAttribute('aria-controls'))
  trigger.addEventListener('click', () => {
    const open = trigger.getAttribute('aria-expanded') !== 'true'
    trigger.setAttribute('aria-expanded', String(open))
    target.hidden = !open
  })
})
