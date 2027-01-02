import time

import jwt
from app.core import security
from app.models.user import LoginSession
from tests.test_workflows import base, institution


def test_jwt_lifecycle(client, db_session):
    me = base+"/auth/me"
    first, second = institution(client), institution(client)
    assert first != second
    for headers in (first,second):
        assert client.get(me, headers=headers).json()["data"]["role"] == "INSTITUTION_ADMIN"
    assert client.post(base+"/auth/logout",headers=first).is_success
    denied = client.get(me,headers=first)
    assert denied.status_code == 401 and denied.headers["www-authenticate"]=="Bearer"
    assert client.get(me,headers=second).is_success
    token = second["Authorization"].split()[1]
    claims = security.decode_access_token(token)
    assert claims["exp"]-claims["iat"] == security.settings.ACCESS_TOKEN_EXPIRE_MINUTES*60
    session = db_session.get(LoginSession,claims["jti"])
    session.expires = int(time.time())-1
    db_session.commit()
    assert client.get(me,headers=second).status_code == 401


def test_invalid_jwt_claims(client):
    token = institution(client)["Authorization"].split()[1]
    claims = security.decode_access_token(token)
    path = base+"/auth/me"
    assert client.get(path).status_code==401
    def rejected(value):
        assert client.get(path,headers={"Authorization":"Bearer "+value}).status_code==401
    rejected("broken")
    rejected(jwt.encode(claims,"a-different-private-test-key-over-32-bytes",algorithm="HS256"))
    for field in ("exp","sub","iss","aud","jti","iat","role","version","token_use","institution_id"):
        rejected(jwt.encode({k:v for k,v in claims.items() if k!=field},security._SIGNING_KEY,algorithm="HS256"))
    for change in ({"aud":"other"},{"iss":"other"},{"token_use":"refresh"},{"exp":1},
                   {"iat":claims["iat"]+3600},{"role":"AICTE_ADMIN"},{"institution_id":None},
                   {"version":999},{"sub":"999"},{"jti":"f"*32}):
        rejected(jwt.encode(claims|change,security._SIGNING_KEY,algorithm="HS256"))
