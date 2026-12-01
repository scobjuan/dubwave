export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'subject-case': [0],
    'body-max-line-length': [0],
    'footer-max-line-length': [0],
    'scope-enum': [
      2,
      'always',
      [
        'detect',
        'adapters',
        'overlay',
        'translate',
        'speech',
        'dub',
        'ui',
        'settings',
        'i18n',
        'a11y',
        'design',
        'e2e',
        'ci',
        'docs',
        'agents',
        'deps',
        'release',
        'main'
      ]
    ]
  }
}
