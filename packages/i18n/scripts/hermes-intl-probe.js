/* eslint-disable */
/**
 * Manual Hermes Intl probe for PLAT-09. Runs the exact Intl calls in src/format.ts
 * through the Hermes VM that React Native 0.74 ships, and prints the results so they
 * can be compared with Jest (Node ICU). Not part of CI: the Hermes VM binary is only
 * shipped for macOS (react-native/sdks/hermesc/osx-bin/hermes).
 *
 *   HERMES="$(cd apps/mobile && node -p "require('path').dirname(require.resolve('react-native/package.json'))")/sdks/hermesc/osx-bin/hermes"
 *   "$HERMES" packages/i18n/scripts/hermes-intl-probe.js
 *
 * The macOS CLI may differ from Hermes on Android, so also check on an Android device.
 */
var out = typeof print === 'function' ? print : console.log;
function show(label, fn) {
  var value;
  try {
    value = JSON.stringify(fn());
  } catch (error) {
    value = 'THROWS ' + error.name + ': ' + error.message;
  }
  out(label + ' => ' + value);
}
function price(locale, cents) {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'CAD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}
var pickup = new Date('2026-01-15T18:30:00Z');

show('Intl APIs', function () {
  return Object.getOwnPropertyNames(Intl).sort();
});
show('typeof Intl.PluralRules', function () {
  return typeof Intl.PluralRules;
});
show('NumberFormat.prototype.formatToParts', function () {
  return typeof Intl.NumberFormat.prototype.formatToParts;
});
show('price en-CA 1499', function () {
  return price('en-CA', 1499);
});
show('price en-CA -1499', function () {
  return price('en-CA', -1499);
});
show('price fr-CA 1499', function () {
  return price('fr-CA', 1499);
});
show('price fr-CA 123456', function () {
  return price('fr-CA', 123456);
});
show('points fr-CA 1250', function () {
  return new Intl.NumberFormat('fr-CA', { maximumFractionDigits: 0 }).format(1250);
});
show('date medium en-CA', function () {
  return new Intl.DateTimeFormat('en-CA', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'America/Edmonton',
  }).format(pickup);
});
show('date medium fr-CA', function () {
  return new Intl.DateTimeFormat('fr-CA', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'America/Edmonton',
  }).format(pickup);
});
show('time en-CA h12 Edmonton', function () {
  return new Intl.DateTimeFormat('en-CA', {
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h12',
    timeZone: 'America/Edmonton',
  }).format(pickup);
});
show('time en-CA h12 Toronto', function () {
  return new Intl.DateTimeFormat('en-CA', {
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h12',
    timeZone: 'America/Toronto',
  }).format(pickup);
});
show('time fr-CA default hourCycle', function () {
  return new Intl.DateTimeFormat('fr-CA', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/Edmonton',
  }).format(pickup);
});
show('time fr-CA h23', function () {
  return new Intl.DateTimeFormat('fr-CA', {
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'America/Edmonton',
  }).format(pickup);
});
show('invalid time zone', function () {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Mars/Olympus' }).format(pickup);
});
