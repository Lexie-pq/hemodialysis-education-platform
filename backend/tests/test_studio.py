import json
import tempfile
import unittest
from pathlib import Path

import httpx

from backend.app.main import Settings, create_app


class StudioTest(unittest.IsolatedAsyncioTestCase):
    async def test_review(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)
            row = dict(question="原题",answer="初稿",boundary="可回答",refs=["a"],support=[],basis="",popular="")
            pack = dict(seed=[dict(row,code="A1")],docs={"1":{"kind":"权威依据"}},
                        refs={"a":{"doc":"1","text":"测试依据"}})
            (path/"fistula.json").write_text(json.dumps(pack),encoding="utf8")
            app = create_app(Settings(data_dir=path, db_path=path/"t.db",
                                      nurse_password="fixture-nurse",patient_password="fixture-patient"))
            async with app.router.lifespan_context(app), httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app),base_url="http://localhost") as c:
                for role in ("patient","nurse"):
                    (await c.post("/api/auth/login",json=dict(username=role,password="fixture-"+role))).raise_for_status()
                    result = await c.get("/api/studio")
                    self.assertEqual(result.status_code,403 if role=="patient" else 200)
                async def change(v,action,expected=200,**kwargs):
                    response=await c.post("/api/studio/change/A1",json=dict(row,version=v,action=action,**kwargs))
                    self.assertEqual(response.status_code,expected,response.text)
                    return response.json()
                await change(1,"提交审核",422,question="修改原题")
                await change(1,"提交审核")
                await change(1,"提交审核",409)
                await change(2,"通过并入库",422)
                await change(2,"退回补充",reason="补充细节")
                row["answer"]="修订稿"
                await change(3,"提交审核")
                saved=await change(4,"通过并入库",checks=["答案","依据","边界"])
                self.assertEqual(saved["status"],"已入库")
                await change(5,"撤回并修订")
                self.assertEqual(len((await c.get("/api/studio/history/A1")).json()),6)

    def test_generated_claims(self):
        from backend.app.studio import unsupported
        source = ["衣袖宜宽松，以防止内瘘受压。"]
        self.assertEqual(unsupported("衣袖宽松些，避免压到内瘘。",source), [])
        self.assertIn("血栓",unsupported("可以降低血栓形成的风险。",source))
        self.assertIn("2小时",unsupported("每2小时观察。",["每12小时观察。"]))
        self.assertFalse(unsupported("每２小时观察。",["每2小时观察。"]))
