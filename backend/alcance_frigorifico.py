from datetime import date, datetime
from zoneinfo import ZoneInfo
from fastapi import APIRouter, HTTPException
from fastapi.encoders import jsonable_encoder


def criar_router_alcance_frigorifico(banco):
    router = APIRouter(tags=['Alcance de Estoque'])

    @router.get('/api/pcp/alcance-estoque')
    def alcance(inicio: date, fim: date, unidade: str = '10,111'):
        unidades = list(dict.fromkeys(unidade.split(',')))
        hoje = datetime.now(ZoneInfo('America/Sao_Paulo')).date()
        if not set(unidades) <= {'10', '111'} or fim < inicio or fim > hoje or (fim-inicio).days > 365:
            raise HTTPException(422, 'Período ou unidade inválidos.')
        with banco() as conn:
            rows = conn.execute(
                'SELECT * FROM pcp.alcance_estoque_bi(%s,%s,%s::text[])',
                (inicio, fim, unidades)).fetchall()
        return jsonable_encoder({'ok': True, 'dados': rows, 'ate': hoje})

    return router
