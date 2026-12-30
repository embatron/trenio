import assert from "node:assert/strict";
import test from "node:test";

import { clubAccountLegalKeys, parseClubAccountLegal } from "./account-legal";

test("club legal fields stay on the account and keep a 9-digit UNP", () => {
  assert.deepEqual(parseClubAccountLegal({}), {
    form: "",
    name: "",
    unp: "",
    address: "",
    requisites: "",
  });
  assert.deepEqual(
    parseClubAccountLegal({
      form: "ooo",
      name: "  ООО Клуб  ",
      unp: "123 456 789",
      address: " Минск, ул. Примерная, 1 ",
      requisites: "  р/с BY00TEST  ",
    }),
    {
      form: "ooo",
      name: "ООО Клуб",
      unp: "123456789",
      address: "Минск, ул. Примерная, 1",
      requisites: "р/с BY00TEST",
    },
  );
  assert.deepEqual(
    clubAccountLegalKeys({
      form: "ip",
      name: "ИП Иванов",
      unp: "",
      address: "",
      requisites: "банк",
    }),
    ["form", "name", "requisites"],
  );
});

test("a short UNP or an unknown form is refused", () => {
  assert.throws(() => parseClubAccountLegal({ unp: "12345" }), /УНП — 9 цифр/);
  assert.throws(() => parseClubAccountLegal({ form: "zao" }), /форму/);
});
