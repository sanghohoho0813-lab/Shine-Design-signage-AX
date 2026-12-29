import type { Quote } from "@/lib/data";
import { COMPANY } from "@/lib/company";
import { filledLines, koreanNumber, lineAmount, quoteTotals, validUntil } from "@/lib/quote";

/* ---------------------------------------------------------------------------
   견적서 종이 (v23) — 화면 미리보기와 인쇄가 같은 이 부품을 쓴다. 치수는 전부 em이라
   미리보기에서는 폭에 맞춰 통째로 줄고, 인쇄에서는 9.5pt로 고정된다(globals.css .paper).
   고객에게 가는 문서다 — 원가·Margin·담당 메모처럼 안에서만 볼 것은 여기에 넣지 않는다.
   공급자 정보는 지명원(lib/company.ts) 그대로. 없는 칸(업태·종목·계좌)은 지어내지 않는다.
--------------------------------------------------------------------------- */

const won = (n: number) => n.toLocaleString("ko-KR");
const dot = (iso: string) => iso.replace(/-/g, ". ") + ".";
const MIN_ROWS = 8;

export function QuotePaper({ quote: q, seal, demo }: { quote: Quote; seal?: string | null; demo?: boolean }) {
  const lines = filledLines(q);
  const t = quoteTotals(q);
  const incl = q.vat === "included";
  const terms = [["납품", q.delivery], ["결제", q.payment], ["비고", q.note]].filter(([, v]) => v.trim());
  return (
    <div className="paper" data-testid="paper">
      {demo && <p className="paper-demo">시연용 — 실제 견적서가 아닙니다</p>}
      <p className="paper-title">견 적 서</p>
      <div className="paper-top">
        <div>
          <p className="paper-to"><b>{q.to || "받는 곳"}</b> 귀중</p>
          <dl className="paper-dl">
            {q.person.trim() && <><dt>참조</dt><dd>{q.person} 님</dd></>}
            <dt>건명</dt><dd><b>{q.title || "건명"}</b></dd>
            <dt>작성일</dt><dd>{dot(q.issued)}</dd>
            <dt>유효기간</dt><dd>{dot(validUntil(q))}까지 ({q.validDays}일)</dd>
            <dt>문서번호</dt><dd>{q.no}{q.rev > 1 ? ` (${q.rev}차)` : ""}</dd>
          </dl>
          <p className="paper-lead">아래와 같이 견적합니다.</p>
        </div>
        <table className="paper-co">
          <tbody>
            <tr><th scope="row">등록번호</th><td colSpan={3}><b>{COMPANY.bizNo}</b></td></tr>
            <tr>
              <th scope="row">상호</th><td>{COMPANY.name}</td>
              <th scope="row">대표</th>
              <td className="paper-ceo">{COMPANY.ceo} <span className="paper-in">(인)</span>{seal && !demo && <img src={seal} alt="" className="paper-seal" /> /* eslint-disable-line @next/next/no-img-element */}</td>
            </tr>
            <tr><th scope="row">주소</th><td colSpan={3}>{COMPANY.address}</td></tr>
            <tr><th scope="row">전화</th><td>{COMPANY.tel}</td><th scope="row">팩스</th><td>{COMPANY.fax}</td></tr>
            <tr><th scope="row">이메일</th><td colSpan={3}>{COMPANY.email}</td></tr>
          </tbody>
        </table>
      </div>

      <p className="paper-sum">
        <span>합계금액</span>
        <b>일금 {koreanNumber(t.total)}원정</b>
        <span className="paper-num">(₩{won(t.total)} · 부가세 포함)</span>
      </p>

      <table className="paper-items">
        <thead>
          <tr><th scope="col" className="w-no">No</th><th scope="col">품목</th><th scope="col" className="w-spec">규격 · 사양</th><th scope="col" className="w-qty">수량</th><th scope="col" className="w-unit">단위</th><th scope="col" className="w-won">단가</th><th scope="col" className="w-won">금액</th></tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={l.id}>
              <td className="c">{i + 1}</td>
              <td>{l.name}</td>
              <td>{l.spec}</td>
              <td className="r">{won(l.qty)}</td>
              <td className="c">{l.unit}</td>
              <td className="r">{won(l.price)}</td>
              <td className="r">{won(lineAmount(l))}</td>
            </tr>
          ))}
          {Array.from({ length: Math.max(0, MIN_ROWS - lines.length) }, (_, i) => (
            <tr key={`b${i}`} aria-hidden><td>&nbsp;</td><td /><td /><td /><td /><td /><td /></tr>
          ))}
        </tbody>
      </table>

      <table className="paper-total">
        <tbody>
          {t.discount > 0 && <><tr><th scope="row">소계</th><td>{won(t.lines)}</td></tr><tr><th scope="row">할인</th><td>−{won(t.discount)}</td></tr></>}
          <tr><th scope="row">공급가액</th><td>{won(t.supply)}</td></tr>
          <tr><th scope="row">부가세</th><td>{won(t.vat)}</td></tr>
          <tr className="sum"><th scope="row">합계</th><td>{won(t.total)}</td></tr>
        </tbody>
      </table>
      <p className="paper-vat">{incl ? "단가와 금액은 부가세가 포함된 값입니다." : "단가와 금액은 부가세 별도입니다."}</p>

      {terms.length > 0 && (
        <dl className="paper-terms">
          {terms.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      )}
    </div>
  );
}
