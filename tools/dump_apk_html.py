import re, zipfile

apk = 'C:\\Users\\draja\\Documents\\divyangjan-calculator\\android\\app\\build\\outputs\\apk\\basic\\debug\\divyangjan-calculator-1.1-test.apk'
z = zipfile.ZipFile(apk)
html = z.read('assets/divyangjan-calculator.html').decode('utf-8', 'ignore')
i = html.find('id="panel-diagnosis"')
seg = html[i:i+14000] if i >= 0 else ''
text = re.sub(r'<script.*?</script>', ' ', seg, flags=re.S)
text = re.sub(r'<style.*?</style>', ' ', text, flags=re.S)
text = re.sub(r'<[^>]+>', ' ', text)
text = re.sub(r'\s+', ' ', text)
print(text[:3500])
