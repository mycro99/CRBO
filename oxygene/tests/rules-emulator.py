"""Tests du contrôle d'accès sur l'émulateur LOCAL : voir le README."""
import base64
import json
import time
import urllib.error
import urllib.request
import uuid

ROOT = 'http://127.0.0.1:8267/v1/projects/demo-crbo-oxygen/databases/(default)/documents'
BASE = 'projects/demo-crbo-oxygen/databases/(default)/documents/'
STOCK = 'crboOxygenStock/centre'
BALANCE = 'crboOxygenBalance/centre'
KEY = 'b' * 32


def encoded(part):
    return base64.urlsafe_b64encode(json.dumps(part).encode()).decode().rstrip('=')


def user(uid):
    return '.'.join([encoded({'alg': 'none', 'typ': 'JWT'}), encoded({
        'aud': 'demo-crbo-oxygen', 'exp': int(time.time()) + 3600, 'sub': uid, 'user_id': uid,
        'iat': int(time.time()), 'iss': 'https://securetoken.google.com/demo-crbo-oxygen',
        'firebase': {'sign_in_provider': 'password'},
    }), ''])


def req(path, token=None, method='GET', payload=None, expected=200):
    headers = {'Content-Type': 'application/json'}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    body = None if payload is None else json.dumps(payload).encode()
    request = urllib.request.Request(ROOT + path, headers=headers, data=body, method=method)
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            text = response.read().decode()
            status = response.status
    except urllib.error.HTTPError as error:
        text, status = error.read().decode(), error.code
    assert status == expected, (method, path, expected, status, text)
    return json.loads(text) if text else None


def fields(data):
    return {key: ({'booleanValue': value} if isinstance(value, bool) else
                  {'integerValue': str(value)} if isinstance(value, int) else
                  {'mapValue': {'fields': fields(value)}} if isinstance(value, dict) else
                  {'stringValue': value}) for key, value in data.items()}


def write(path, payload, time_field=False):
    operation = {'update': {'name': BASE + path, 'fields': fields(payload)}}
    if time_field:
        operation['updateTransforms'] = [{'fieldPath': 'createdAt', 'setToServerValue': 'REQUEST_TIME'}]
    return operation


def commit(*writes, token=None, expected=200):
    return req(':commit', token, 'POST', {'writes': writes}, expected)


def docs(id, key=KEY, first=2, second=1, resulting=(3, 3)):
    return [
        write('crboOxygenReceipts/' + id, {'b5': first, 'b10': second}),
        write('crboOxygenWithdrawals/' + id, {'b5': first, 'b10': second, 'name': 'Équipe fictive', 'token': key}, True),
        write(BALANCE, {'b5': resulting[0], 'b10': resulting[1], 'lastWithdrawal': id}),
    ]


staff, outsider = user('staff-test'), user('non-staff')
commit(write('crboOxygenStaff/staff-test', {'enabled': True}), token='owner')
req('/crboOxygenStaff/staff-test', staff)
req('/crboOxygenStaff/non-staff', outsider, expected=404)
req('/crboOxygenStaff/staff-test', outsider, expected=403)
commit(write('crboOxygenStaff/non-staff', {}), token=outsider, expected=403)
initial = write(STOCK, {'token': KEY, 'ordered': {'b5': 0, 'b10': 0}})
balance = write(BALANCE, {'b5': 5, 'b10': 4, 'lastWithdrawal': ''})
commit(initial, balance, expected=403)
commit(initial, balance, token=outsider, expected=403)
commit(initial, balance, token=staff)
req('/' + BALANCE)
req('/' + STOCK, staff)
req('/' + STOCK, expected=403)
req('/' + STOCK, outsider, expected=403)
req('/crboOxygenActions', expected=403)
receipt_id = str(uuid.uuid4())
req('/crboOxygenReceipts/' + receipt_id, expected=404)
commit(docs(receipt_id)[2], expected=403)
commit(*docs(receipt_id)[:2], expected=403)
commit(*docs(receipt_id, key='a' * 32), expected=403)
commit(*docs(receipt_id, first=-2, resulting=(7, 3)), expected=403)
commit(*docs(receipt_id, resulting=(50, 50)), expected=403)
commit(*docs(receipt_id))
req('/crboOxygenWithdrawals/' + receipt_id, staff)
req('/crboOxygenWithdrawals/' + receipt_id, expected=403)
req('/crboOxygenReceipts/' + receipt_id)
req('/crboOxygenReceipts', expected=403)
commit(*docs(receipt_id, resulting=(1, 2)), expected=403)
current = req('/' + BALANCE)['fields']
assert current['b5']['integerValue'] == '3'
assert current['b10']['integerValue'] == '3'
commit(write(BALANCE, {'b5': 8, 'b10': 3, 'lastWithdrawal': receipt_id}), token=outsider, expected=403)
commit(write(BALANCE, {'b5': 8, 'b10': 3, 'lastWithdrawal': receipt_id}),
       write('crboOxygenActions/receive', {'kind': 'receive', 'b5': 5, 'b10': 0}, True),
       token=staff)
commit(write(STOCK, {'token': 'c' * 32, 'ordered': {'b5': 0, 'b10': 0}}), token=staff)
commit(*docs(str(uuid.uuid4()), resulting=(6, 2)), expected=403)
commit(*docs(str(uuid.uuid4()), key='c' * 32, resulting=(6, 2)))
print('OK — lecture publique, retrait atomique, accès Staff, limites, rejeu et remplacement du QR.')
