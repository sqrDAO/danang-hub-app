const js = require("@eslint/js");
const globals = require("globals");
const jsdoc = require("eslint-plugin-jsdoc");

// Google style, inlined from eslint-config-google 0.14.0 (Apache-2.0), which
// only ships an eslintrc config. Rules already in eslint:recommended and the
// jsdoc rules removed from eslint 9 core are left out; require-jsdoc comes back
// below through eslint-plugin-jsdoc.
const googleRules = {
  "no-cond-assign": "off",
  "curly": ["error", "multi-line"],
  "guard-for-in": "error",
  "no-caller": "error",
  "no-extend-native": "error",
  "no-extra-bind": "error",
  "no-invalid-this": "error",
  "no-multi-spaces": "error",
  "no-multi-str": "error",
  "no-new-wrappers": "error",
  "no-throw-literal": "error",
  "no-with": "error",
  "prefer-promise-reject-errors": "error",
  "array-bracket-spacing": ["error", "never"],
  "block-spacing": ["error", "never"],
  "brace-style": "error",
  "camelcase": ["error", {properties: "never"}],
  "comma-dangle": ["error", "always-multiline"],
  "comma-spacing": "error",
  "comma-style": "error",
  "computed-property-spacing": "error",
  "eol-last": "error",
  "func-call-spacing": "error",
  "indent": ["error", 2, {
    CallExpression: {arguments: 2},
    FunctionDeclaration: {body: 1, parameters: 2},
    FunctionExpression: {body: 1, parameters: 2},
    MemberExpression: 2,
    ObjectExpression: 1,
    SwitchCase: 1,
    ignoredNodes: ["ConditionalExpression"],
  }],
  "key-spacing": "error",
  "keyword-spacing": "error",
  "max-len": ["error", {
    code: 80,
    tabWidth: 2,
    ignoreUrls: true,
    ignorePattern: "goog.(module|require)",
  }],
  "new-cap": "error",
  "no-array-constructor": "error",
  "no-multiple-empty-lines": ["error", {max: 2}],
  "no-new-object": "error",
  "no-tabs": "error",
  "no-trailing-spaces": "error",
  "object-curly-spacing": "error",
  "one-var": ["error", {var: "never", let: "never", const: "never"}],
  "operator-linebreak": ["error", "after"],
  "padded-blocks": ["error", "never"],
  "quote-props": ["error", "consistent"],
  "semi": "error",
  "semi-spacing": "error",
  "space-before-blocks": "error",
  "space-before-function-paren": ["error", {
    asyncArrow: "always",
    anonymous: "never",
    named: "never",
  }],
  "spaced-comment": ["error", "always"],
  "switch-colon-spacing": "error",
  "arrow-parens": ["error", "always"],
  "generator-star-spacing": ["error", "after"],
  "no-var": "error",
  "prefer-const": ["error", {destructuring: "all"}],
  "prefer-rest-params": "error",
  "prefer-spread": "error",
  "rest-spread-spacing": "error",
  "yield-star-spacing": ["error", "after"],
};

module.exports = [
  {
    ignores: [
      "migrate-bookings-hours.js",
      "migrate-amenities-hours.js",
      // eslint 8 linted only .js; keep the one-off .cjs scripts out of scope.
      "**/*.cjs",
    ],
  },
  js.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2020,
      sourceType: "commonjs",
      globals: globals.node,
    },
    plugins: {jsdoc},
    rules: {
      ...googleRules,
      // eslint 9 changed the default to "all"; keep eslint 8's behavior so an
      // unused `catch (error)` binding stays allowed.
      "no-unused-vars": ["error", {args: "none", caughtErrors: "none"}],
      "jsdoc/require-jsdoc": ["error", {
        require: {
          FunctionDeclaration: true,
          MethodDefinition: true,
          ClassDeclaration: true,
        },
      }],
      "no-restricted-globals": ["error", "name", "length"],
      "prefer-arrow-callback": "error",
      "quotes": ["error", "double", {allowTemplateLiterals: true}],
      // The repository is checked out with CRLF on Windows; don't make
      // predeploy lint depend on the developer's Git line-ending setting.
      "linebreak-style": "off",
    },
  },
];
