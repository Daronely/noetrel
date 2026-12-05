import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const java = read('android/app/src/main/java/com/backstagecoding/sara/MainActivity.java');
const body = (from: string, until: string) => java.slice(java.indexOf(from), java.indexOf(until, java.indexOf(from) + from.length));

test('Android foreground location requires a feature disclosure even if Android has already granted permission', () => {
  const confirm = body('private void confirmForegroundLocation(', 'private void placeResult(');
  assert.match(confirm, /\.setMessage\(message\)/);
  assert.match(confirm, /\.setPositiveButton\(R\.string\.places_continue, \(d, w\) -> proceed\.run\(\)\)/);
  assert.match(confirm, /\.setNegativeButton\(R\.string\.places_not_now, \(d, w\) -> decline\.run\(\)\)/);
  assert.match(confirm, /\.setOnCancelListener\(d -> decline\.run\(\)\)/);

  const place = body('public void savePlaceHere(', '/** Phase 36:');
  assert.match(place, /confirmForegroundLocation\(R\.string\.save_location_title, R\.string\.save_location_message/);
  assert.match(place, /\(\) -> requestSavePlace\(name, page\)/);
  assert.doesNotMatch(place, /getCurrentLocation|requestPermissions|locateAndSave/);
  const helper = body('private void helperLocate(', 'private void requestHelperLocation(');
  assert.match(helper, /confirmForegroundLocation\(R\.string\.helper_location_title, R\.string\.helper_location_message/);
  assert.match(helper, /\(\) -> requestHelperLocation\(precise, page\)/);
  assert.doesNotMatch(helper, /requestPermissions|helperFix/);
  assert.match(java, /if \(code == REQ_SAVE_PLACE\)/);
});

test('WebView location asks in-app and rechecks the connected origin before a grant', () => {
  const browser = body('public void onGeolocationPermissionsShowPrompt(', 'public boolean onShowFileChooser(');
  assert.match(browser, /confirmForegroundLocation\(R\.string\.web_location_title, R\.string\.web_location_message/);
  assert.match(browser, /if \(!isConnectedLocationPage\(page, origin\)/);
  assert.match(browser, /callback\.invoke\(origin, false, false\)/);
  assert.doesNotMatch(browser, /requestPermissions|callback\.invoke\(origin, true/);

  const origin = body('private boolean isConnectedLocationPage(', 'private void requestWebLocation(');
  assert.match(origin, /view == web/);
  assert.match(origin, /Net\.sameOrigin\(Net\.server\(this\), origin\)/);
  assert.match(origin, /Net\.sameOrigin\(view\.getUrl\(\), origin\)/);
  const request = body('private void requestWebLocation(', 'private void placeResult(');
  assert.match(request, /if \(!isConnectedLocationPage\(view, origin\)/);
  assert.match(java, /boolean ok = isConnectedLocationPage\(pendingGeoView, pendingGeoOrigin\)/);
});

test('background place reminders are enabled only by accepting their separate disclosure', () => {
  const places = body('private void showPlacesDisclosure(', 'private void confirmForegroundLocation(');
  assert.match(places, /\.setPositiveButton\(R\.string\.places_continue, \(d, w\) -> \{\s*Net\.prefs\(this\)\.edit\(\)\.putBoolean\("places", true\)/);
  assert.doesNotMatch(places.slice(places.indexOf('.setNegativeButton')), /putBoolean\("places", true\)|askPlacePermissions\(/);
  const toggle = body('case "places":', 'case "appLock":');
  assert.match(toggle, /else showPlacesDisclosure\(\)/);
  assert.doesNotMatch(toggle, /putBoolean\(name, on\)/);
});

test('Android discloses all location uses in each supported app locale', () => {
  const locationKeys = ['places_message', 'save_location_title', 'save_location_message', 'helper_location_title', 'helper_location_message', 'web_location_title', 'web_location_message', 'location_not_allowed'];
  for (const suffix of ['', '-de', '-es', '-fr', '-it', '-pt-rBR']) {
    const strings = read(`android/app/src/main/res/values${suffix}/strings.xml`);
    for (const key of locationKeys) assert.match(strings, new RegExp(`<string name="${key}">.+</string>`), `${key} in ${suffix || 'English'}`);
  }
  const english = read('android/app/src/main/res/values/strings.xml');
  assert.match(english, /name="places_message">Noetrel collects location data[^<]+when the app is closed or not in use[^<]+arrival or departure events/);
  assert.match(english, /name="save_location_message">[^<]+precise location[^<]+your connected server[^<]+until you delete/);
  assert.match(english, /name="helper_location_message">[^<]+one location reading[^<]+your connected server[^<]+AI model/);
  assert.match(english, /name="web_location_message">[^<]+precise or approximate location[^<]+connected server/);
});
