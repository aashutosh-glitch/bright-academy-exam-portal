import 'dotenv/config';
import { PrismaClient, UserRole } from '@prisma/client';

const prisma = new PrismaClient();

const single = (text, options, answer, points = 2, remark) => ({
  type: 'SINGLE', text, options, correctKeys: [answer], points, ...(remark ? { remark } : {})
});
const multi = (text, options, answers, points = 2) => ({
  type: 'MULTI', text, options, correctKeys: answers, points
});
const numeric = (text, answer, points = 2) => ({
  type: 'NUMERIC', text, options: { answer: String(answer), tolerance: 0 }, correctKeys: [String(answer)], points
});
const matrix = (text, rows, columns, answers, points = 2, remark) => ({
  type: 'MATRIX', text, options: { rows, columns }, correctKeys: answers, points, ...(remark ? { remark } : {})
});

const questions = [
  single('A sole trader purchased a machine for $750 for long-term use but incorrectly posted Dr Repairs expense $750, Cr Bank $750. What type of error is this?', {
    A: 'Extraction error', B: 'Error of omission', C: 'Error of commission', D: 'Error of principle'
  }, 'D'),
  single('Which statement is not true?', {
    A: 'The extended trial balance is not a book of prime entry.',
    B: 'Only cash purchases are recorded in the purchase day book.',
    C: 'Contra entries agreed with credit customers who are also suppliers affect the individual payables and receivables ledger account balances.',
    D: 'Settlement discount received is recorded as income when taken, unless it was anticipated when the invoice was issued.'
  }, 'B'),
  single('The receivables collection period at Pop increased from 35 days to 46 days. Which is not a valid explanation?', {
    A: 'Credit terms offered to customers have been extended.',
    B: 'There are several irrecoverable debts that have yet to be written off.',
    C: 'Pop has reduced the number of employees working in credit control.',
    D: 'Pop increased the prompt-payment discount that it offers.'
  }, 'D'),
  single('A business sublets surplus office space. In the year ended 30 June 20X5, cash received from tenants was $83,700. Rent in arrears and in advance were: 30 June 20X4, $3,800 arrears and $2,400 advance; 30 June 20X5, $4,700 arrears and $3,000 advance. What rental income belongs in profit or loss for the year ended 30 June 20X5?', {
    A: '$84,000', B: '$83,400', C: '$80,600', D: '$86,800'
  }, 'A'),
  single('Which is a valid reason for an accountant to close off the general ledger accounts and produce a trial balance?', {
    A: 'The trial balance highlights all errors and proves every account balance is correct.',
    B: 'The trial balance contains exactly the same headings as the financial statements.',
    C: 'It enables the accountant to check whether total debits equal total credits before preparing the final accounts.',
    D: 'Accountants are legally required to produce a trial balance.'
  }, 'C'),
  single('Which statement is true about businesses registered for sales tax and the relevant tax authority?', {
    A: 'Businesses should pay over input tax on purchases to the tax authority.',
    B: 'The tax authority refunds output tax shown on sales returns whenever it exceeds input tax.',
    C: 'Businesses submit periodic sales-tax returns showing output and input tax, and pay the net amount when output tax exceeds input tax for the period.',
    D: 'Businesses submit periodic returns and pay the tax authority when input tax exceeds output tax.'
  }, 'C'),
  single('Which are valid reasons for a business to register voluntarily for sales tax? (i) Exempt sales exceed the compulsory-registration limit. (ii) Taxable sales exceed the compulsory-registration limit. (iii) The business falls under a specified limit but makes standard-rated supplies and is not charged input tax by suppliers. (iv) The business falls under a specified limit but makes zero-rated supplies and is charged input tax by suppliers.', {
    A: '(i) and (ii)', B: '(i) and (iii)', C: '(iii) and (iv)', D: '(ii) and (iv)'
  }, 'C'),
  single('A client’s general-ledger balance is $2,358 credit and the bank-statement balance is $1,053 debit. The difference is explained by unpresented cheques and outstanding lodgements. How should the bank balance be reported in the final accounts?', {
    A: 'Current asset of $1,053', B: 'Current liability of $1,053', C: 'Current asset of $2,358', D: 'Current liability of $2,358'
  }, 'D'),
  single('At 30 November 20X1, receivables are analysed as follows: less than 30 days, $70,866 (nil allowance); 30–59 days, $25,250 (10% allowance); 60 days and over, $10,808 (50% allowance). What should the allowance for receivables be?', {
    A: '$2,525', B: '$5,404', C: '$7,929', D: '$10,808'
  }, 'C', 2, 'Use the solution key’s 10% allowance for balances 30–59 days. The practice sheet appears to contain a 0% transcription error in this row.'),
  single('A firm has these product R transactions: 1 Feb 20X1, buy 10 units at $300; 11 Feb, buy 12 at $250; 1 Apr, sell 8 at $400; 1 Aug, buy 6 at $200; 1 Dec, sell 12 at $400. Using periodic weighted-average cost, what is inventory value at year end?', {
    A: '$Nil', B: '$2,057.14', C: '$2,400.00', D: '$2,007.20'
  }, 'B'),
  single('Phil’s non-current asset register shows a net book value of $271,200, but the general-ledger non-current asset account shows $251,200 because a disposed asset was not removed from the register. Which is a possible combination of disposal proceeds and profit or loss on disposal?', {
    A: 'Proceeds $30,000; profit $10,000', B: 'Proceeds $30,000; net book value $10,000', C: 'Proceeds $30,000; loss $10,000', D: 'Proceeds $10,000; net book value $10,000'
  }, 'A'),
  single('Val has extended and totalled her extended trial balance but has not entered profit or loss for the period. The statement-of-financial-position debit column is less than its credit column. Which statement is correct?', {
    A: 'Val made a profit; the statement-of-profit-or-loss debit total is less than its credit total.',
    B: 'Val made a loss; the statement-of-profit-or-loss debit total is less than its credit total.',
    C: 'Val made a profit; the statement-of-profit-or-loss debit total is greater than its credit total.',
    D: 'Val made a loss; the statement-of-profit-or-loss debit total is greater than its credit total.'
  }, 'D'),
  single('Bruce and Larry share partnership profits and losses equally. Eddie joins, goodwill of $12,000 is removed immediately, and the new profit-sharing ratio is 2:2:1. What adjustment is made to the partners’ capital accounts when goodwill is removed?', {
    A: 'Debit Bruce $6,000 and Larry $6,000.',
    B: 'Credit Bruce $6,000 and Larry $6,000.',
    C: 'Debit Bruce $4,800, Larry $4,800 and Eddie $2,400.',
    D: 'Credit Bruce $4,800, Larry $4,800 and Eddie $2,400.'
  }, 'C'),
  single('Which statements about suspense accounts are true? (i) A suspense account is temporary. (ii) It can be opened when a trial balance does not balance. (iii) Its balance is an expense in profit or loss. (iv) It can only be used for revenue expenditure.', {
    A: '(i) and (ii) only', B: '(ii) and (iii) only', C: '(i), (ii) and (iii)', D: '(i), (iii) and (iv)'
  }, 'A'),
  multi('Holdsteady Co.’s financial information is shown below. Which TWO statements are correct?', {
    i: 'Holdsteady Co. had a net cash outflow of $10,200 in 20X7.',
    ii: 'The liquidity of Holdsteady Co. improved in 20X7.',
    iii: 'Holdsteady Co. may be experiencing rapid growth that is causing it to run out of working capital.',
    iv: 'The cash position is improving partly because Holdsteady Co. is paying creditors later in 20X7.',
    __contentTables: [{
      columns: ['', '20X7', '20X6'], rows: [
        ['Inventory', '$13,600', '$10,700'], ['Trade receivables', '$11,200', '$7,100'], ['Cash at bank', '—', '$6,000'],
        ['Bank overdraft', '$4,200', '—'], ['Trade payables', '$16,400', '$12,800']
      ]
    }]
  }, ['i', 'iii']),
  single('The interpretation of ratios allows investors to: (1) form an expectation of future company performance; (2) compare two companies as possible future investments; (3) gain assurance that financial statements are correct; (4) calculate a future dividend. Which statements are correct?', {
    A: '3 and 4 only', B: '1 and 2 only', C: '1, 2 and 4 only'
  }, 'B'),
  matrix('Classify each measure as profitability or efficiency.', [
    { id: 'asset_turnover', text: 'Asset turnover' }, { id: 'cash_cycle', text: 'The cash operating cycle' },
    { id: 'net_margin', text: 'Net profit margin' }, { id: 'payable_period', text: 'Trade payable payment period' }
  ], [{ id: 'profitability', label: 'Profitability' }, { id: 'efficiency', label: 'Efficiency' }], [
    'asset_turnover:efficiency', 'cash_cycle:efficiency', 'net_margin:profitability', 'payable_period:efficiency'
  ], 2),
  single('On 21 December 20X4, Ming purchased 6,000 components at a retail price of $12 each. The supplier gave a $2-per-unit trade discount and a further $0.50-per-unit discount if paid within two months. At 31 December, Ming had not paid and planned to pay on 28 January 20X5. What is the correct journal entry at year end?', {
    A: 'Dr purchases $72,000; Cr discount received $12,000; Cr payable $60,000',
    B: 'Dr purchases $72,000; Cr payable $72,000',
    C: 'Dr purchases $60,000; Cr discount received $3,000; Cr cash $57,000',
    D: 'Dr purchases $57,000; Cr payable $57,000',
    E: 'Dr purchases $60,000; Cr payable $60,000'
  }, 'D'),
  single('A rent invoice for $420 was recorded as $240 in rent expense, and a suspense account was opened for the trial-balance difference. What journal entry corrects the error?', {
    A: 'Dr Suspense $180; Cr Rent $180 — error of transposition',
    B: 'Dr Rent $180; Cr Suspense $180 — error of commission',
    C: 'Dr Suspense $180; Cr Rent $180 — error of commission',
    D: 'Dr Rent $180; Cr Suspense $180 — error of transposition'
  }, 'D'),
  numeric('Target Co. faces a $3.5 million customer claim. The lawyer estimates an 80% chance that the claim will succeed. What amount should be recognised as a provision?', 3500000),
  multi('Which TWO situations are unlikely to represent control over an investee?', {
    i: 'Owning 55% and being able to elect 4 of the 7 directors.',
    ii: 'Owning 51%, but contractual decisions need unanimous shareholder consent.',
    iii: 'Currently exercisable options that would increase shareholding to 55%.',
    iv: 'Owning 40% of shares but having the majority of voting rights within the company.',
    v: 'Owning 35% of ordinary shares and 80% of preference shares.'
  }, ['ii', 'v']),
  multi('Olaf Co.’s financial statements for the year ended 31 March 20X4 were approved on 20 July 20X4. Which TWO events after the reporting period are non-adjusting?', {
    i: 'Inventory held at 31 March at original cost $45,000 was sold in June for $25,000.',
    ii: 'A fire on 2 May destroyed 5% of the total inventory in the main warehouse.',
    iii: 'A strike that began on 1 April stopped production for 10 weeks before settlement.',
    iv: 'A customer legal action commenced on 1 December 20X3; at 31 May legal opinion confirmed probable damages of $175,000.'
  }, ['ii', 'iii']),
  matrix('Benfield Co. has two outstanding legal claims. Case 1 is a $650,000 claim against Benfield, filed in January 20X4, considered probable to succeed. Case 2 is a $430,000 claim brought by Benfield against another entity, considered probable to win. Classify each for the year ended 30 April 20X4.', [
    { id: 'case1', text: 'Case 1: claim against Benfield' }, { id: 'case2', text: 'Case 2: claim by Benfield' }
  ], [
    { id: 'provision', label: 'Recognise as provision' }, { id: 'disclose', label: 'Disclose as note' },
    { id: 'none', label: 'No adjustment or disclosure' }
  ], ['case1:provision', 'case2:disclose'], 2),
  matrix('According to IAS 16, Property, Plant and Equipment, decide whether each statement is correct. Statement 1: If a company revalues land and buildings, all items of property, plant and equipment should be reported at fair value. Statement 2: Changing depreciation from reducing balance to straight line requires calculating carrying amount at the change date and depreciating over the remaining useful life.', [
    { id: 'statement1', text: 'Statement 1' }, { id: 'statement2', text: 'Statement 2' }
  ], [{ id: 'correct', label: 'Correct' }, { id: 'incorrect', label: 'Incorrect' }], ['statement1:incorrect', 'statement2:correct'], 2),
  matrix('A business received $18,000 rent for 1 April 20X0 to 31 March 20X1. How should each part be treated in the financial statements for the year ended 31 December 20X0?', [
    { id: 'jan_mar', text: 'January–March 20X1 ($4,500)' }, { id: 'apr_dec', text: 'April–December 20X0 ($13,500)' }
  ], [{ id: 'deferred', label: 'Deferred income (liability)' }, { id: 'income', label: 'Recognised as income in the year' }], [
    'jan_mar:deferred', 'apr_dec:income'
  ], 2),
  single('Which statement about reconciling a payables-ledger account to a supplier statement is correct?', {
    A: 'The reconciliation must always start with the supplier-statement balance.',
    B: 'Goods in transit from the supplier, not yet received by the business, would typically explain a difference.',
    C: 'Any difference must always mean the business made an error.',
    D: 'A payment not yet processed by the supplier could never explain a difference.'
  }, 'B'),
  numeric('During the year, $2,700 of irrecoverable debts were written off. Trade receivables after write-off were $150,000; the allowance rate is 4%, and the allowance brought forward was $5,000. What is receivables expense in profit or loss?', 3700),
  single('Which statements about the Conceptual Framework are correct? (i) Consistency requires identical treatment regardless of changed circumstances. (ii) Monetary measurement includes items that can be expressed objectively in monetary terms. (iii) Prudence involves caution so assets and income are not overstated and liabilities and expenses are not understated. (iv) Materiality concerns whether omission or misstatement could influence users’ economic decisions.', {
    A: 'All of the above', B: 'None of the above', C: '(i), (ii), (iii)', D: '(ii), (iii), (iv)'
  }, 'D'),
  single('How are the financial statements affected by writing off irrecoverable debts?', {
    A: 'Assets increase; liabilities and equity are unchanged.',
    B: 'Assets decrease; liabilities increase; equity is unchanged.',
    C: 'Assets decrease; liabilities are unchanged; equity decreases.',
    D: 'Assets increase; liabilities decrease; equity increases.'
  }, 'C'),
  single('C Co.’s financial statements for the year ended 31 December 2005 were approved on 14 March 2006. On that date, one material event affected year-end financial performance and another material event affected the year-end financial position. Which events should be adjusted for?', {
    A: '1 only', B: 'Neither 1 nor 2', C: '2 only', D: '1 and 2'
  }, 'D'),
  multi('Which TWO statements help Michael assess the efficiency of Gamma Co.?', {
    i: 'The average length of time taken to collect money from customers.',
    ii: 'The annual growth in the company’s turnover.',
    iii: 'The productivity of individual employees.',
    iv: 'The remaining useful life of individual non-current assets.'
  }, ['i', 'iii']),
  single('Care Co. made a loss of $67,500. Assets were revalued, increasing revaluation surplus by $145,000. Interim dividends of $30,000 were paid, and a prior-year final dividend of $25,000 was paid at the beginning of the year. What is total comprehensive income?', {
    A: '$145,000', B: '$52,500', C: '$77,500', D: '$47,500'
  }, 'C'),
  matrix('Are the following statements true or false?', [
    { id: 'accrual', text: 'Accrual accounting records income earned and expenses incurred in the financial year, regardless of when invoices are issued or cash is received or paid.' },
    { id: 'sfp', text: 'The statement of financial position presents financial performance for an accounting period.' }
  ], [{ id: 'true', label: 'True' }, { id: 'false', label: 'False' }], ['accrual:true', 'sfp:false'], 2),
  numeric('A motor vehicle cost $12,000 on 1 January 20X4 and was depreciated at 25% straight-line. It was exchanged on 1 January 20X7 for a new vehicle costing $20,000; the balance of $18,400 was paid by cheque. What was the loss on disposal of the old vehicle?', 1400),
  numeric('David’s cash-at-bank ledger had an opening debit balance of $500. Amanda paid $400 by bank transfer. David invoiced Jamie $350 on credit, and paid a $600 invoice before taking a 4% settlement discount. What was the closing bank balance?', 324),
  {
    text: 'Question 36 — Stringer Co.: Non-current assets and equity (15 marks)\n\nMartin works in the accounts department of Stringer Co., a limited-liability company with a 31 December 20X9 year end. Prepare the non-current-asset disclosure note and retained-earnings ledger account.\n\nAdditional information: On 1 January 20X9, plant was acquired for $400,000 cash and land and buildings were revalued to $4,000,000, of which $3,600,000 relates to buildings. Neither is recorded in the ledger. Depreciation is 2% straight-line on buildings and 10% straight-line on plant; charge depreciation to cost of sales. The dividend paid is the interim dividend on ordinary share capital; the preference dividend has not been accounted for.\n\nTask 1 (1 mark): Which TWO ledger accounts are debited when land and buildings are revalued upwards?\nTask 2 (1 mark): Which ONE ledger account is credited?\nTask 3 (1 mark): Which ledger account is debited for the year’s depreciation?\nTask 4 (7 marks): Complete the non-current-assets movement schedule for the year ended 31 December 20X9.\nTask 5 (5 marks): State whether each item belongs in the statement of changes in equity.',
    type: 'WRITTEN', points: 15, correctKeys: [], remark: 'Solution key: Task 1 debit land-and-buildings cost and accumulated-depreciation accounts; Task 2 credit revaluation surplus; Task 3 debit cost of sales. Task 4 schedule ($’000): land/buildings: opening 3,500; additions nil; revaluation 500; closing cost 4,000; opening accumulated depreciation 350; revaluation reduction (350); charge 72; closing accumulated depreciation 72; carrying value 3,928. Plant/machinery: opening 1,200; additions 400; revaluation nil; closing cost 1,600; opening accumulated depreciation 40; charge 160; closing accumulated depreciation 200; carrying value 1,400. Task 5: redeemable preference shares No; preference dividend No; revaluation surplus Yes; ordinary dividend Yes; share premium Yes.',
    options: { __contentTables: [{ caption: 'Trial balance extracts at 31 December 20X9 ($’000)', columns: ['Account', 'Dr', 'Cr'], rows: [
      ['Plant and machinery at cost at 1 January 20X9', '1,200', ''], ['Plant and machinery accumulated depreciation at 1 January 20X9', '', '40'],
      ['Land and buildings at cost at 1 January 20X9', '3,500', ''], ['Land and buildings accumulated depreciation at 1 January 20X9', '', '350'],
      ['Ordinary share capital, $1 shares', '', '2,500'], ['Share premium', '', '1,000'], ['5% redeemable preference shares', '', '500'],
      ['Retained earnings at 1 January 20X9', '', '705'], ['Inventory at 1 January 20X9', '332', ''], ['Trade receivables', '320', ''],
      ['Allowances for receivables', '', '6'], ['Cash', '137', ''], ['Trade payables', '', '189'], ['Dividend paid', '40', ''],
      ['Draft profit for the year before additional information', '', '239'], ['Total', '5,529', '5,529']
    ] }, { caption: 'Non-current-assets movement schedule ($’000)', columns: ['', 'Land and buildings', 'Plant and machinery'], rows: [
      ['Cost or valuation at 1 January 20X9', '', ''], ['Additions', '', ''], ['Revaluation', '', ''], ['Cost or valuation at 31 December 20X9', '', ''],
      ['Accumulated depreciation at 1 January 20X9', '', ''], ['Less: revaluation', '', ''], ['Add: charge for the year', '', ''],
      ['Accumulated depreciation at 31 December 20X9', '', ''], ['Carrying value at 31 December 20X9', '', '']
    ] }] }
  },
  {
    text: 'Question 37 — Walever Co. and Noval Co.: Consolidation (15 marks)\n\nSeveral years ago Walever Co. acquired 70% of the ordinary share capital of Noval Co. Their statements of profit or loss for the year ended 31 December 20X9 are shown below. During the year, Walever sold goods to Noval for $180,000; 60% remained in Noval’s inventory at year end. Walever applies a 20% mark-up on cost.\n\nTask 1 (3 marks): Complete the four statements about voting power, control, other shareholders and group accounts.\nTask 2 (3.5 marks): Complete the consolidated statement of profit or loss extract.\nTask 3 (2 marks): State the formula for profit attributable to the non-controlling interest and the owners of the parent.\nTask 4 (2 marks): Calculate the unrealised-profit adjustment.\nTask 5 (1.5 marks): Complete the statements about the unrealised-profit adjustment.\nTask 6 (3 marks): Classify each proposed investment as subsidiary, associate or investment.',
    type: 'WRITTEN', points: 15, correctKeys: [], remark: 'Solution key: Task 1: Majority; Control; Non-controlling interest; Consolidate. Task 2 ($’000): revenue 98,220; operating expenses 14,120; interest received 10; taxation 6,400. Task 3: NCI = 30% × Noval profit after tax; owners of parent = group profit after tax − NCI. Task 4: unrealised profit = $180,000 × 20/120 × 60% = $18,000. Task 5: subtract from; cost of sales; none. Task 6: in order, Associate; Investment; Associate; Subsidiary; Investment; Subsidiary.',
    options: { __contentTables: [{ caption: 'Statements of profit or loss ($’000)', columns: ['', 'Walever Co.', 'Noval Co.'], rows: [
      ['Revenue', '70,000', '28,400'], ['Less: cost of sales', '38,000', '12,000'], ['Gross profit', '32,000', '16,400'],
      ['Less: operating expenses', '8,720', '5,400'], ['Add: interest received', '10', '—'], ['Profit before tax', '23,290', '11,000'],
      ['Less: income tax expense', '4,100', '2,300'], ['Profit for the year', '19,190', '8,700']
    ] }, { caption: 'Consolidated statement of profit or loss extract ($’000)', columns: ['Line item', 'Amount'], rows: [
      ['Revenue', ''], ['Less: operating expenses', ''], ['Add: interest received', ''], ['Less: taxation', '']
    ] }, { caption: 'Investment proposals', columns: ['Proposal', 'Subsidiary', 'Associate', 'Investment'], rows: [
      ['50% preference and 30% ordinary shares; significant influence', '', '', ''], ['More than 50% preference-share capital only', '', '', ''],
      ['30% ordinary shares; significant influence', '', '', ''], ['30% ordinary shares; control by agreement', '', '', ''],
      ['More than 50% preference-share capital and debt', '', '', ''], ['More than 50% ordinary share capital', '', '', '']
    ] }] }
  }
];

if (questions.length !== 37 || questions.slice(0, 35).reduce((sum, question) => sum + question.points, 0) !== 70 || questions.reduce((sum, question) => sum + question.points, 0) !== 100) {
  throw new Error('Mock 1 question count or mark totals do not match the source paper');
}

async function main() {
  const email = process.env.MOCK1_CREATED_BY_EMAIL || process.env.SEED_ADMIN_EMAIL;
  const creator = email
    ? await prisma.user.findUnique({ where: { email } })
    : await prisma.user.findFirst({ where: { role: { in: [UserRole.ADMIN, UserRole.SUPER_ADMIN] }, status: 'ACTIVE' } });
  if (!creator || ![UserRole.ADMIN, UserRole.SUPER_ADMIN].includes(creator.role)) {
    throw new Error('Set MOCK1_CREATED_BY_EMAIL to an existing active admin account');
  }
  const existing = await prisma.exam.findFirst({ where: { title: 'Mock 1 Practice', createdById: creator.id } });
  if (existing) throw new Error('Mock 1 Practice already exists for this admin; refusing to create a duplicate');

  const now = new Date();
  const exam = await prisma.exam.create({
    data: {
      title: 'Mock 1 Practice',
      subjectName: 'Financial Accounting',
      durationMinutes: 60,
      totalMarks: 100,
      passMarks: 40,
      timerEnabled: true,
      status: 'DRAFT',
      reviewEnabled: false,
      startAt: new Date(now.getTime() - 60_000),
      endAt: new Date(now.getTime() + 5 * 365 * 24 * 60 * 60 * 1000),
      createdById: creator.id,
      questions: { create: questions.map((question, index) => ({ ...question, sortOrder: index + 1 })) }
    },
    include: { questions: { select: { id: true } } }
  });
  await prisma.auditLog.create({ data: {
    actorId: creator.id, action: 'EXAM_CREATED', entityType: 'Exam', entityId: exam.id,
    after: { title: exam.title, questionCount: exam.questions.length, totalMarks: exam.totalMarks, status: exam.status }
  } });
  console.log(`Created draft ${exam.title} (${exam.questions.length} questions, ${exam.totalMarks} marks).`);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
