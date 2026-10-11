import re, zipfile

apk = 'C:\\Users\\draja\Documents\divyangjan-calculator\android\app\build\outputs\apk\basic\debug\divyangjan-calculator-1.1-test.apk'
z = zipfile.ZipFile(apk)
html = z.read('assets/divyangjan-calculator.html').decode('utf-8', 'ignore')
print('test APK: ' + apk.split('\\')[-1])
print('engine 1.1: ' + str('ENGINE_VERSION = \'1.1\'' in html))
print('save-dlg: ' + str('save-dlg' in html))
print('push-name auto-populate: ' + str('auto-filled with the diagnosis name' in html))
tabs = re.findall(r'data-panel="([a-z]+)"', html)
print('tab order: ' + ' > '.join(tabs))
z.close()
