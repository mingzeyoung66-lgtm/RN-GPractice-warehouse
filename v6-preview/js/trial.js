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
