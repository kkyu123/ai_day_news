import React, { createContext, useContext, useEffect, useRef, useState } from "react";

const words: Record<string, string> = {
  "远期市盈率": "股价除以预期每股盈利，英文常写作 Forward PE。预测的盈利调低时，即使股价不变，这个倍数也会升高。",
  "市销率": "市值除以过去一年的营业收入，也叫 PS。市销率 5 倍，表示市场为每 1 元年收入支付 5 元。它不告诉你公司是否盈利。",
  "自由现金流": "经营活动产生的现金净额减去资本开支。它与净利润不同，也容易受预付款或大笔设备采购影响。",
  "分位": "这里看过去几个财年末有多少次估值低于本期。样本少时只能作粗略参照。",
  "回撤": "这里以最近 52 周的盘中高点为参照，计算当期收盘价比它低多少。不是个人盈亏。",
  "个百分点": "两个百分数直接相减。个股涨 3%，指数涨 1%，个股就多涨 2 个百分点。",
  "利多": "这件事可能帮助公司多卖产品、降低成本，或减轻风险。投资者可能早有预期，股价当天也可能下跌。",
  "利空": "这件事可能让公司少赚钱或增加风险。还要看事情是否发生、影响有多大，不代表一定要卖。",
  "分化": "同一件事有得有失，或不同公司受到的影响相反。例如降价能吸引客户，也可能让每笔订单赚得更少。",
  "追涨": "看到股价已经明显上涨，担心错过而跟着买。买得越贵，未来要赚到同样的回报，公司往往要有更好的表现。",
  "加仓": "已经有这只股票，再买一些。加仓会让它的涨跌对你的账户影响更大。",
  "减持": "卖出已经持有的部分或全部股票，降低这只股票对账户的影响。没有持仓就不用减。",
  "做多": "预期价格会上涨。直接买入股票是做多的一种方式。晨报里的做多条件只表示何时值得重新评估。",
  "做空": "先借股票卖出，以后再买回来还。股价越涨，买回的成本越高，亏损可能超过最初投入。新手不建议尝试。",
  "逼空": "股价上涨，做空的人被迫买回股票还券，买盘又把价格推得更高。",
  "借券": "借入股票，之后要按约定还回去。需要付费，出借方也可能提前收回。",
  "仓位": "投入某项资产的钱占投资账户的比例。比如账户有 1 万元，买了 1000 元某只股票，这只股票的仓位就是 10%。",
  "指数": "用一组股票的价格变化反映某个市场或行业的整体走势。指数涨了，不等于里面每只股票都涨了。",
  "纳斯达克 100 指数": "由在纳斯达克上市的大型非金融公司组成的指数，和大盘里的纳斯达克综合指数不同。成分股变化时，跟踪它的基金通常也会调整持股。",
  "收盘价": "常规交易时段结束后确定的价格。晨报用它和前一个交易日的收盘价比较，不把盘前盘后交易混进来。",
  "涨跌幅": "这次收盘价相对上一交易日收盘价变了多少。昨天收 100 元、今天收 103 元，涨幅就是 3%。",
  "成交量": "这段时间里一共成交了多少股。成交量大只说明交易活跃，买卖双方对后市的判断可能完全不同。",
  "中位数": "把一组数从小到大排好，取排在中间的数。例如 1、2、3、4、100 的中位数是 3。极端值对它的影响比对平均数小。",
  "估值": "股价贵不贵，要结合这家公司能赚多少钱、未来增长和风险来判断。股价数字小，不等于股票便宜。",
  "营业利润率": "每 100 元营业收入，扣掉营业成本和经营费用后还留下多少营业利润。用营业利润除以收入，再乘 100%。",
  "毛利率": "收入扣掉营业成本，剩下的部分占收入多少。卖 100 元、成本 65 元，毛利率就是 35%。还没扣完其他费用，所以不等于净利润率。",
  "复购": "老客户又下了一次订单。对卖设备的公司来说，这比客户只试用过一次更能说明需求能否持续。",
  "验收": "客户检查产品或设备，确认达到合同要求。签约、交货、验收和收到钱，可能发生在不同时间。",
  "量产": "能按一定规模持续生产，已经过了只做样品的阶段。还要看卖出多少、赚多少钱。",
  "预训练": "用大量资料让模型学习基础能力的阶段。研究如何训练模型，和日常使用模型写邮件或代码是两回事。",
  "token": "AI 处理文字时使用的小单位，一段文字可以拆成许多个 token。部分服务会根据输入和输出的 token 数计费。",
  "开源": "按一套许可条件公开软件代码，别人可以在规定范围内查看、使用和修改。配套的算力、托管和支持仍可能收费。",
  "GPU": "图形处理器，擅长同时做大量计算，常用来训练和运行 AI 模型。",
  "HBM": "高带宽内存。它能快速把数据送给 AI 芯片，但成本较高。",
  "SSD": "固态硬盘，用于长期保存数据。组装更多硬盘与制造更多存储芯片是不同工序。",
  "PCB": "印刷电路板，负责连接芯片等电子元件。做电路板的厂家和卖生产设备的厂家是两门不同的生意。",
  "推理": "模型训练好之后，用它回答问题或完成任务的过程。每次回答都要消耗算力和电力。",
  "显存": "显卡上临时存放计算数据的内存。容量不够时，大模型可能跑不动或运行得很慢。",
};
const parts = new RegExp("(" + Object.keys(words).sort((a,b) => b.length - a.length).join("|") + ")", "gu");
const WordContext = createContext<(word: string) => void>(() => {});

export function Words({ children }: { children: string }) {
  const open = useContext(WordContext);
  const marked = new Set<string>();
  return <>{children.split(parts).map((piece, i) => {
    if (i % 2 === 0 || marked.has(piece) || marked.size >= 2) return piece;
    marked.add(piece);
    return <button key={i} type="button" className="word" aria-label={"解释：" + piece}
      aria-haspopup="dialog" onClick={() => open(piece)}>{piece}</button>;
  })}</>;
}

export function DictionaryButton() {
  const open = useContext(WordContext);
  return <button type="button" className="tool dictionary-button" aria-label="打开术语表" aria-haspopup="dialog" onClick={() => open("")}>
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d="M12 6C8 3 5 4 2 4.5V19c3-.8 7-.6 10 1 3-1.6 7-1.8 10-1V4.5C19 4 16 3 12 6Zm0 0v14"/>
    </svg><span>术语表</span>
  </button>;
}

export function Dictionary({ children }: { children: React.ReactNode }) {
  const modal = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [word, setWord] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (word === null) return;
    const dialog = modal.current!;
    if (!dialog.open) dialog.showModal();
    if (!word) search.current?.focus();
  }, [word]);
  const hits = Object.keys(words).filter(term => !query.trim() ||
    (term + " " + words[term]).toLowerCase().includes(query.trim().toLowerCase()));
  return <WordContext.Provider value={setWord}>
    {children}
    <dialog className="dictionary" ref={modal} aria-labelledby="words-title"
      onKeyDown={e => {
        if (e.key === "Escape") { e.preventDefault(); e.currentTarget.close(); }
      }}
      onClose={() => { setWord(null); setQuery(""); }}
      onClick={e => { if (e.target === modal.current) modal.current.close(); }}>
      <div>
        <header>
          <h2 id="words-title">{word || "术语表"}</h2>
          <button type="button" className="round-tool" onClick={() => modal.current?.close()} aria-label="关闭术语表">×</button>
        </header>
        {word ? <>
          <p>{words[word]}</p>
          <button className="inline-action" type="button" onClick={() => setWord("")}>查看全部术语 →</button>
        </> : <>
          <input ref={search} type="search" placeholder="输入术语，例如 毛利率" aria-label="搜索术语" value={query}
            onChange={e => setQuery(e.target.value)}/>
          <dl key={query} tabIndex={0}>{hits.map(term => <div key={term}><dt>{term}</dt><dd>{words[term]}</dd></div>)}</dl>
          {!hits.length && <p role="status">没找到这个词，试试更短的关键词。</p>}
        </>}
        <footer>延伸阅读：<a href="https://www.investor.gov/introduction-investing" target="_blank" rel="noopener noreferrer">投资入门</a>
          <a href="https://www.investor.gov/introduction-investing/general-resources/news-alerts/alerts-bulletins/investor-bulletins-51" target="_blank" rel="noopener noreferrer">做空风险</a> · Investor.gov</footer>
      </div>
    </dialog>
  </WordContext.Provider>;
}
