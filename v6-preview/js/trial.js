const TrialQuestions = [
  {
    id: 'trial-01', format: 'Traditional', type: 'Multiple choice', rule: 'zeroOne',
    records: [['Nursing note', 'The client reports dizziness when standing at the bedside.']],
    stem: 'Which action should the nurse take first?',
    parts: [{label: 'Select one response', options: ['Assist the client back to a seated position.', 'Ask the client to walk to the doorway.', 'Leave to obtain a blood pressure cuff.'], keys: [0], n: 1}],
    why: 'Helping the client sit immediately reduces the risk of falling while the nurse assesses the symptoms.'
  },
  {
    id: 'trial-02', format: 'Traditional', type: 'Multiple choice', rule: 'zeroOne',
    records: [['Nursing note', 'A client with hearing loss is preparing for discharge.']],
    stem: 'Which approach should the nurse use during discharge teaching?',
    parts: [{label: 'Select one response', options: ['Speak from the doorway.', 'Face the client and reduce background noise.', 'Ask the client to sign the instructions before discussing them.'], keys: [1], n: 1}],
    why: 'Facing the client and reducing competing noise makes speech and visual cues easier to follow.'
  },
  {
    id: 'trial-03', format: 'NGN', type: 'Matrix multiple choice', rule: 'zeroOne',
    records: [['Nursing note', 'A client reports that the IV site feels tight and cool. Swelling is visible around the site.']],
    stem: 'For each action, indicate whether it is appropriate when infiltration is suspected.',
    parts: [
      {label: 'Stop the infusion.', options: ['Appropriate', 'Inappropriate'], keys: [0], n: 1},
      {label: 'Increase the infusion rate.', options: ['Appropriate', 'Inappropriate'], keys: [1], n: 1},
      {label: 'Assess the affected site and surrounding tissue.', options: ['Appropriate', 'Inappropriate'], keys: [0], n: 1}
    ],
    why: 'Stop the infusion and assess the site. Increasing the rate would allow more fluid to enter the tissue.'
  }
];

(() => {
  const part = (label, options, keys, n = keys.length) => ({label, options, keys, n});
  function add(format, type, stem, chart, parts, why, rule = 'zeroOne') {
    TrialQuestions.push({
      id: 'trial-' + String(TrialQuestions.length + 1).padStart(2, '0'),
      format, type, stem, records: typeof chart === 'string' ? [['Nursing note', chart]] : chart,
      parts, why, rule
    });
  }
  function single(chart, stem, options, answer, why) {
    add('Traditional', 'Multiple choice', stem, chart, [part('Answer', options, [answer])], why);
  }
  single('A client brings a pill organizer without labels to the admission interview.',
    'Which action helps the nurse verify the home medication list?',
    ['Match the tablets by color alone.', 'Ask the client’s pharmacy for a current dispensing list.', 'Record only the medications prescribed during this admission.'], 1,
    'The pharmacy list provides drug names and strengths that the nurse can reconcile with the client’s actual use.');
  single('Two clients on the same unit have the same surname.',
    'Which identifiers should the nurse use before collecting a specimen?',
    ['Room number and bed number', 'Surname and room number', 'Full name and date of birth'], 2,
    'Use two person-specific identifiers. Room and bed assignments can change.');
  single('The nurse is preparing an oral medication for a client with a documented swallowing difficulty.',
    'What should the nurse do before crushing an extended-release tablet?',
    ['Check with the pharmacist for a suitable formulation.', 'Crush the tablet and mix it into applesauce.', 'Split the tablet into quarters.'], 0,
    'Crushing or splitting some extended-release products changes how quickly the medication is released.');
  single('A client has an intact heel that remains red after pressure is relieved.',
    'Which intervention is appropriate?',
    ['Massage the reddened area.', 'Offload the heel and reassess the skin.', 'Apply direct heat to the heel.'], 1,
    'Offloading limits ongoing pressure. Massage and heat can further injure vulnerable tissue.');
  single('A client with a healing abdominal incision is learning to cough after surgery.',
    'Which instruction should the nurse give?',
    ['Lie flat and hold your breath.', 'Avoid coughing for the next two days.', 'Hold a pillow firmly against the incision while coughing.'], 2,
    'Supporting the incision can reduce discomfort and help the client cough effectively.');
  single('A client who speaks limited English is learning to use a new inhaler.',
    'Which action best verifies understanding?',
    ['Use a qualified interpreter and ask the client to demonstrate inhaler use.', 'Ask the client to nod if the instructions are clear.', 'Ask a visitor to sign the teaching form.'], 0,
    'Demonstration through a qualified interpreter lets the nurse assess the client’s technique.');
  single('A client’s urinary drainage bag touches the floor during a transfer.',
    'How should the nurse position the bag after the transfer?',
    ['Above the level of the bladder.', 'Below the bladder and off the floor.', 'On the mattress next to the client.'], 1,
    'Keeping the bag below bladder level supports drainage. Keeping it off the floor limits contamination.');
  single('A client receiving a blood transfusion develops new chills and back pain.',
    'Which action should the nurse take first?',
    ['Document the findings after the infusion ends.', 'Decrease the transfusion rate.', 'Stop the transfusion.'], 2,
    'Stop exposure to the blood product immediately when a transfusion reaction is suspected.');
  single('A postpartum client reports soaking a pad rapidly and feeling faint.',
    'Which response is the priority?',
    ['Stay with the client and call for immediate assistance.', 'Have the client walk to the bathroom.', 'Tell the client this is expected postpartum bleeding.'], 0,
    'Rapid bleeding with faintness can signal hemorrhage and requires immediate assessment and assistance.');
  single('An anxious client says, “I cannot stop thinking about tomorrow’s procedure.”',
    'Which response invites the client to share their concerns?',
    ['“You should try to stay positive.”', '“What worries you most about the procedure?”', '“Everyone feels that way.”'], 1,
    'An open-ended question invites the client to identify the concern that matters most to them.');
  single('A child arrives for a medication dose prescribed in mg/kg. The last weight in the chart is from six months ago.',
    'Which action should the nurse take before calculating the dose?',
    ['Use the age listed in the chart.', 'Estimate weight from the child’s height.', 'Obtain a current weight in kilograms.'], 2,
    'A current measured weight in kilograms is needed for a weight-based dose.');
  single('A client asks to stop a dressing change because of sharp new pain.',
    'Which action should the nurse take?',
    ['Pause and assess the pain and wound before continuing.', 'Complete the dressing change before responding.', 'Ask the client to wait until the next scheduled analgesic.'], 0,
    'New sharp pain warrants assessment before care continues.');
  add('Traditional','Ordered response','Arrange these actions for a clean procedure in the correct order.',
    'The nurse is preparing to perform a clean dressing change.',
    [part('Sequence', ['Apply clean gloves.', 'Gather required supplies.', 'Perform hand hygiene.'], [1,2,0])],
    'After gathering supplies, perform hand hygiene immediately before donning clean gloves.');

  const chart = [
    ['Nursing note', 'A client receiving mealtime insulin becomes shaky, sweaty, and hungry before lunch. The client is alert and able to swallow.'],
    ['Vital signs', 'Pulse: 106/min. Respirations: 18/min.'],
    ['Laboratory results', 'Capillary blood glucose: 54 mg/dL.']
  ];
  const ngn = (type, stem, records, parts, why, rule) => add('NGN', type, stem, records, parts, why, rule);
  ngn('Bow-tie','Complete the diagram for this acute change.',chart,[
    part('护理措施 · Actions', ['Give a fast-acting carbohydrate by mouth.', 'Recheck capillary glucose in 15 minutes.', 'Give the scheduled rapid-acting insulin now.'], [0,1]),
    part('最可能病情 · Condition', ['Hypoglycemia','Hyperglycemia','Fluid overload'], [0]),
    part('监测指标 · Parameters', ['Capillary glucose','Mental status','Calf circumference'], [0,1])
  ],'Symptoms and a low glucose level support hypoglycemia. Treat promptly and monitor glucose and neurologic status.');
  ngn('Drag-and-drop cloze','Complete the safety statement by placing one response in each blank.',
    'The nurse is preparing to assist a client with an unsteady gait to a wheelchair.',[
      part('Before the transfer, the nurse should ___ the wheelchair brakes.', ['Lock','Release','Remove'], [0]),
      part('During the transfer, the nurse should keep the client’s feet on ___ until seated.', ['The floor','Raised footrests','A pillow'], [0])
    ],'Lock the brakes, move footrests out of the way, and provide a stable surface for the client’s feet.');
  ngn('Drag-and-drop rationale','Select the finding and the action it supports.',
    'A pressure injury risk assessment shows that a client cannot reposition without help.',[
      part('Risk finding', ['Limited mobility','Clear speech'], [0]),
      part('Action', ['Assist with repositioning','Limit access to fluids'], [0])
    ],'Limited mobility increases sustained pressure. Assist with repositioning and monitor skin integrity.','rationale');
  ngn('Drop-down cloze','Complete the statement about preventing specimen identification errors.',
    'A specimen is collected at the client’s bedside.',[
      part('Label the specimen ___ using two identifiers.', ['at the bedside','in the break room','after transport'], [0])
    ],'Labeling at the bedside allows the nurse to match the specimen to the correct client.');
  ngn('Drop-down rationale','Complete the clinical interpretation and its supporting reason.',chart,[
    part('The client likely has ___', ['hypoglycemia','hyperglycemia'], [0]),
    part('as supported by ___', ['glucose of 54 mg/dL','respirations of 18/min'], [0])
  ],'A glucose of 54 mg/dL with adrenergic symptoms supports hypoglycemia.','rationale');
  ngn('Drop-down table','For each situation, select the corresponding action.',
    'The nurse is reviewing fall-prevention measures.',[
      part('Client cannot reach the call light.', ['Place it within reach','Remove it from the bed'], [0]),
      part('A spill is present next to the bed.', ['Cover it with a towel','Block access and arrange prompt cleaning'], [1])
    ],'Accessible call lights and clear, dry walking paths reduce fall risk.');
  ngn('Text cloze','Type the missing word in English.',
    'A client is experiencing a blood glucose level below the normal range.',[
      part('The clinical term is ___', ['hypoglycemia','hypoglycaemia'], [0,1], null)
    ],'Hypoglycemia is an abnormally low blood glucose level. Both English spellings are accepted.');
  ngn('Highlight text','Highlight the two findings that suggest worsening respiratory status.',
    'The nurse reassesses a client with shortness of breath.',[
      part('Reassessment note', ['New use of accessory muscles.','The client is wearing glasses.','Unable to speak a full sentence.','A family member is at bedside.'], [0,2])
    ],'Accessory muscle use and inability to speak in full sentences suggest increased work of breathing.','plus');
  ngn('Highlight table','Highlight the finding that requires urgent follow-up.',
    'The nurse reviews this set of postoperative findings.',[
      part('Findings', ['Urine output | 45 mL in the last hour','Respiratory rate | 8/min after IV opioid administration','Temperature | 37.1 °C'], [1])
    ],'A respiratory rate of 8/min after an opioid raises concern for respiratory depression.');
  ngn('Trend','Which trend requires prompt reassessment?',
    [['Serial assessments','Time | 09:00 | 09:30 | 10:00\nRespirations/min | 18 | 24 | 32\nPain rating | 5 | 4 | 3'],
     ['Nursing note','The client is receiving routine postoperative observations.']],[
      part('Trend', ['Increasing respiratory rate','Decreasing reported pain','Stable respiratory rate'], [0])
    ],'A progressively rising respiratory rate warrants prompt reassessment even when pain is improving.');
  ngn('Matrix multiple response','For each finding, select every applicable safety action.',
    'The nurse is assisting a client who becomes dizzy on standing.',[
      part('Client reports dizziness while standing.', ['Support the client','Assist the client to sit','Ask the client to walk alone'], [0,1]),
      part('Dizziness persists when sitting.', ['Support the client','Assist the client to sit','Ask the client to walk alone'], [0])
    ],'Provide support and prevent an unassisted fall. Continue assessment while the client is seated.','plus');
  ngn('Multiple response grouping','Select the findings and actions relevant to preventing skin breakdown.',
    'An immobile client needs help to reposition.',[
      part('Findings', ['Persistent heel redness','Moist skin from incontinence','Clear speech'], [0,1]),
      part('Actions', ['Offload the heels','Keep skin clean and dry','Massage areas of persistent redness'], [0,1])
    ],'Persistent redness and moisture raise concern. Offload pressure and manage moisture without massaging vulnerable skin.','plus');
  ngn('Select N','Select two findings that support the suspected problem of dehydration.',
    'A client has had poor oral intake for two days.',[
      part('Findings', ['Dry oral mucosa','Concentrated urine','Moist oral mucosa','Increased dilute urine output'], [0,1])
    ],'Dry mucosa and concentrated urine can support concern about inadequate fluid intake.');
  ngn('Multiple response SATA','Select all actions that reduce the risk of medication errors.',
    'The nurse receives a verbal order during a time-sensitive situation.',[
      part('Actions', ['Read back the order.','Clarify any unclear dose units.','Assume an unfamiliar abbreviation is standard.','Verify the intended client.'], [0,1,3], null)
    ],'Read back the order, clarify ambiguous elements, and verify the client before administration.','plus');
})();
