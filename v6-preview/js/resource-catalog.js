const ResourceCatalog = (() => {
  const records = [
    ['MED-01','4. 词根.pdf','补充资料','原始资料归档','中英对照词根表，含常用词缀及例词。','Space · MED-01 附件'],
    ['MED-02','The Language of Medicine 词根词缀总结','主资料','Davi-Ellen Chabner','教材术语表摘录，含词根、前后缀与组合形式。','Space · MED-02 附件'],
    ['KNOW-01','Saunders Comprehensive Review 第9版','综合护理','Elsevier','六门护理学科的复习框架。','资料库 › NCLEX-RN Reference Library › Saunders Comprehensive Review NCLEX-RN 9th Edition (2023).pdf'],
    ['KNOW-02','Nursing School Bundle 2024','综合护理','NurseInTheMaking','图解速记，覆盖护理评估、基础护理及常见系统。','资料库 › Nursing Knowledge › Nursing school bundle (NurseInTheMaking LLC) (Z-Library) (2).pdf'],
    ['KNOW-03','Archer Review Interactive NCLEX Workbook 2024','综合护理','Archer Review','涵盖成人各系统、基础护理、产儿科、精神及临床判断的练习册。','资料库 › Nursing Knowledge › Archer ReviewT题库PDF.pdf'],
    ['KNOW-04','RN药物总结.xlsx','药理学','原始资料归档','药物分类、用途、不良反应与护理要点。','Space · KNOW-04 附件（RN药物总结 (2).xlsx）'],
    ['EXAM-01','2026 NCLEX-RN Test Plan','官方资料','NCSBN','官方考试大纲，涵盖 Client Needs、临床判断及考试设计。','Space · EXAM-01 附件','https://www.nclex.com/files/2026_rn_test-plan.pdf'],
    ['EXAM-03','NCLEX Candidate Bulletin','待补充','NCSBN','预留考试报名与考生须知。',null],
    ['EXAM-04','NYSED纽约州RN执照申请指南','待补充','NYSED','预留纽约州 RN 执照申请官方指南。',null],
    ['QB-01','NCSBN Sample Pack','官方资料','NCSBN','官方样题与 NGN 题型示例。','Space · QB-01 附件','https://www.nclex.com/prepare'],
    ['QB-02','NGN Strategies','NGN专项','Elsevier','临床判断、题型和案例解析。','Space · QB-02 附件'],
    ['QB-03','Saunders Q&A 第9版','综合题库','Elsevier','按考试内容分类的练习题与解析。','资料库 › Question Banks › Saunders Q&A 9th习题册.pdf'],
    ['QB-04','Respiratory (1)','人体系统专项','原始资料归档','呼吸系统病例与护理解析。','资料库 › Question Banks › Respiratory(1).pdf'],
    ['QB-05','Respiratory (2)','人体系统专项','原始资料归档','儿科与成人呼吸系统病例参考。','Space · QB-05 附件'],
    ['QB-06','Urinary-Renal','人体系统专项','原始资料归档','泌尿与肾脏六阶段病例。','Space · QB-06 附件'],
    ['QB-07','Integumentary','人体系统专项','原始资料归档','皮肤与烧伤病例参考。','Space · QB-07 附件']
  ].map(([id,name,category,source,description,location,url])=>({id,name,category,source,description,location,url}));
  const byId=new Map(records.map(record=>[record.id,record]));
  const core=['KNOW-01','KNOW-02','KNOW-03'];
  const groups={
    roots:[['主资料',['MED-02']],['补充资料',['MED-01']]],
    knowledge:['基础护理','成人护理','儿童护理','妇产科护理','精神科护理','药理学'].map(name=>
      [name,name==='药理学'?[...core,'KNOW-04']:core]),
    rn:[['NCSBN官方考试大纲',['EXAM-01']],['报考指南',['EXAM-03','EXAM-04']]],
    pdf:[['官方资料',['EXAM-01','QB-01']],['综合题库',['QB-03']],['NGN专项',['QB-02']],['人体系统专项',['QB-04','QB-05','QB-06','QB-07']],['其他模块PDF索引',['MED-01','MED-02','KNOW-01','KNOW-02','KNOW-03']]]
  };
  return {byId,groups};
})();
