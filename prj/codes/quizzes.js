// ============================================================
// quizzes.js : the quizzes that are always available.
// "answer" must be written exactly like one of the choices.
// The agent can create more quizzes when a real AI is connected.
// ============================================================

const readyQuizzes = [
  {
    topic: "Math",
    questions: [
      { question: "What is the derivative of x³?", choices: ["3x²", "x²", "3x", "x⁴ / 4"], answer: "3x²" },
      { question: "What is ln(1)?", choices: ["0", "1", "e", "It doesn't exist"], answer: "0" },
      { question: "What is the limit of 1/x when x goes to +∞?", choices: ["0", "1", "+∞", "−∞"], answer: "0" },
      { question: "Which function is an antiderivative of 2x?", choices: ["x²", "2", "2x²", "x / 2"], answer: "x²" },
      { question: "How many real solutions does x² + 4 = 0 have?", choices: ["None", "One", "Two", "Four"], answer: "None" }
    ]
  },
  {
    topic: "Physics",
    questions: [
      { question: "What is the unit of force?", choices: ["Newton", "Joule", "Watt", "Pascal"], answer: "Newton" },
      { question: "A car drives in a straight line at constant speed. What is the total force on it?", choices: ["Zero", "Equal to its weight", "In the direction of motion", "Against the motion"], answer: "Zero" },
      { question: "What is the formula for kinetic energy?", choices: ["½mv²", "mgh", "mv", "ma"], answer: "½mv²" },
      { question: "What is the speed of light in a vacuum, approximately?", choices: ["3 × 10⁸ m/s", "3 × 10⁶ m/s", "340 m/s", "3 × 10¹⁰ m/s"], answer: "3 × 10⁸ m/s" },
      { question: "The voltage stays the same and the resistance doubles. What happens to the current?", choices: ["It is divided by two", "It doubles", "It stays the same", "It becomes zero"], answer: "It is divided by two" }
    ]
  },
  {
    topic: "Chemistry",
    questions: [
      { question: "What is the pH of pure water at 25 °C?", choices: ["7", "0", "1", "14"], answer: "7" },
      { question: "What is the symbol of sodium?", choices: ["Na", "S", "So", "Sn"], answer: "Na" },
      { question: "How many particles are in one mole?", choices: ["6.02 × 10²³", "6.02 × 10¹³", "9.81 × 10²³", "3 × 10⁸"], answer: "6.02 × 10²³" },
      { question: "What is the charge of an electron?", choices: ["Negative", "Positive", "Zero", "It changes"], answer: "Negative" },
      { question: "Which gas forms when zinc reacts with hydrochloric acid?", choices: ["Hydrogen", "Oxygen", "Carbon dioxide", "Nitrogen"], answer: "Hydrogen" }
    ]
  },
  {
    topic: "Biology",
    questions: [
      { question: "Where is most of the DNA in a human cell?", choices: ["In the nucleus", "In the membrane", "In the ribosomes", "In the cytoplasm"], answer: "In the nucleus" },
      { question: "Which part of the cell makes most of its ATP?", choices: ["Mitochondrion", "Nucleus", "Ribosome", "Golgi apparatus"], answer: "Mitochondrion" },
      { question: "How many chromosomes are in a normal human body cell?", choices: ["46", "23", "48", "92"], answer: "46" },
      { question: "What does meiosis produce?", choices: ["Gametes", "Skin cells", "Red blood cells", "Neurons"], answer: "Gametes" },
      { question: "Which blood cells fight infections?", choices: ["White blood cells", "Red blood cells", "Platelets", "Plasma cells only"], answer: "White blood cells" }
    ]
  }
];
