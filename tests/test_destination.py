"""Real navigable URL tests. No external services or personal data required."""
from __future__ import annotations
import os
os.environ.setdefault("PRODUCTION","false")
os.environ.setdefault("DATABASE_URL","sqlite:///./test_growa.sqlite3")
os.environ.setdefault("DEMO_SEED","true")
os.environ.setdefault("BOOTSTRAP_ADMIN_EMAIL","admin@example.test")
os.environ.setdefault("BOOTSTRAP_ADMIN_PASSWORD","CiOnlyStrongSecret-2026-NotProduction")
os.environ.setdefault("PUBLIC_BASE_URL","http://testserver")
os.environ.setdefault("ALLOWED_HOSTS","testserver,localhost,127.0.0.1")
from fastapi.testclient import TestClient
from app.main import app

import pytest
from app import marketplace_auth

@pytest.fixture(autouse=True)
def reset_test_rate_limits():
    # Keep the synthetic requests from independent tests from sharing a rate bucket.
    with marketplace_auth.attempt_lock:
        marketplace_auth.attempts.clear()
    yield
    with marketplace_auth.attempt_lock:
        marketplace_auth.attempts.clear()


from uuid import uuid4

def sign_in_visitor(client):
    result = client.post("/api/marketplace/register", json={"username": "test-" + uuid4().hex[:16], "name": "Test visitor", "password": "Test-Only-Strong-Passphrase"})
    assert result.status_code == 201, result.text

DESTINATION_ROUTES=[
    "/mazatlan",
    "/mazatlan/historia",
    "/mazatlan/lugares",
    "/mazatlan/cultura",
    "/mazatlan/guia",
    "/mazatlan/lugares/plazuela-machado",
    "/mazatlan/lugares/teatro-angela-peralta",
    "/mazatlan/lugares/olas-altas",
    "/mazatlan/lugares/catedral",
    "/mazatlan/lugares/museo-arqueologico",
    "/mazatlan/lugares/faro",
    "/mazatlan/lugares/malecon",
    "/mazatlan/lugares/mercado-pino-suarez",
    "/mazatlan/lugares/plazuela-republica",
]

def test_destination_deep_links_refreshable():
    with TestClient(app) as client:
        sign_in_visitor(client)
        for url in DESTINATION_ROUTES:
            response=client.get(url)
            assert response.status_code==200,(url,response.text[:250])
            assert 'text/html' in response.headers['content-type']
            assert 'id="main"' in response.text
            assert '/static/mazatlan-data.js' in response.text
            assert '/static/mazatlan.js' in response.text
            assert 'id="destination-toggle"' in response.text

def test_missing_editorial_route_is_404():
    with TestClient(app) as client:
        sign_in_visitor(client)
        for path in ("/mazatlan/otro","/mazatlan/lugares/ficticio"):
            assert client.get(path).status_code==404

def test_standalone_navigation_and_assets():
    with TestClient(app) as client:
        sign_in_visitor(client)
        for route in ("/explorar","/planificar","/comunidad","/itinerarios","/aliados"):
            result=client.get(route)
            assert result.status_code==200,route
            assert 'data-go="explore"' in result.text
        home=client.get("/", follow_redirects=False)
        assert home.status_code==307
        assert home.headers["location"]=="/static/trip-planner.html#home"
        shell=client.get(home.headers["location"].split("#")[0]).text
        assert 'data-public-route="home"' in shell
        assert 'data-public-route="transportation"' in shell
        assert 'services-main-link' in shell
        marketplace=client.get("/static/marketplace.js").text
        assert 'id="growa-home-view"' in marketplace
        assert 'id="home-packages"' in marketplace
        assert marketplace.index('id="marketplace-services"') < marketplace.index('id="medical-network-entry-title"')
        assert 'medical-network.js?v=3' in shell
        assert 'data-open-medical-network' in marketplace
        assert 'service-details.js?v=2' in shell
        assert 'GrowaServiceDetails.open' in marketplace
        assert 'data-market-quote-list' in marketplace
        assert 'renderHomePackages(offers,esc,money,categoryPhotos)' in marketplace
        assert 'id="growa-services-view"' in marketplace
        assert 'homeView.hidden=!isHome' in marketplace
        assert 'servicesView.hidden=isHome' in marketplace
        assert 'class="marketplace-entry-grid"' not in marketplace
        assert 'Included &amp; important details' not in marketplace
        assert 'marketplace.js?v=partner-market-1' in shell
        services=client.get("/services?service=medical", follow_redirects=False)
        assert services.status_code==307
        assert services.headers["location"].endswith("#services-medical")
        legacy=client.get("/hospitality").text
        assert 'href="/mazatlan"' in legacy
        assert 'data-story-target="dest-history"' not in legacy
        for path in ("/static/mazatlan.css","/static/mazatlan-data.js","/static/mazatlan.js"):
            assert client.get(path).status_code==200,path
