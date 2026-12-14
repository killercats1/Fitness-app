/** Built-in reference data: exercises, common foods and workout templates. */

export interface Exercise {
  name: string;
  muscle: string;
  equipment: "none" | "dumbbells" | "gym";
  met: number;
  cue: string;
}

export const EXERCISES: Exercise[] = [
  { name: "Push-up", muscle: "Chest", equipment: "none", met: 3.8, cue: "Body in a straight line, lower chest to just above the floor." },
  { name: "Bodyweight Squat", muscle: "Legs", equipment: "none", met: 5, cue: "Sit hips back, knees track over toes, chest up." },
  { name: "Lunge", muscle: "Legs", equipment: "none", met: 4, cue: "Long step, back knee drops toward the floor, front knee stays stacked." },
  { name: "Glute Bridge", muscle: "Glutes", equipment: "none", met: 3.5, cue: "Drive through heels, squeeze glutes at the top." },
  { name: "Plank", muscle: "Core", equipment: "none", met: 3.8, cue: "Elbows under shoulders, brace like someone will poke your stomach." },
  { name: "Mountain Climber", muscle: "Core / Cardio", equipment: "none", met: 8, cue: "Hips level, drive knees quickly toward the chest." },
  { name: "Burpee", muscle: "Full body", equipment: "none", met: 8, cue: "Squat, kick back to plank, return and jump. Scale by stepping." },
  { name: "Jumping Jack", muscle: "Cardio", equipment: "none", met: 7.7, cue: "Land softly, keep a steady rhythm." },
  { name: "Pike Push-up", muscle: "Shoulders", equipment: "none", met: 4, cue: "Hips high, lower the top of your head toward the floor." },
  { name: "Superman", muscle: "Back", equipment: "none", met: 3, cue: "Lift arms and legs together, pause, lower with control." },
  { name: "Dead Bug", muscle: "Core", equipment: "none", met: 3, cue: "Low back pressed to the floor while extending opposite arm and leg." },
  { name: "Brisk Walk", muscle: "Cardio", equipment: "none", met: 4.3, cue: "Pace where you can talk but not sing." },
  { name: "Running", muscle: "Cardio", equipment: "none", met: 9.8, cue: "Relaxed shoulders, quick light steps." },
  { name: "Dumbbell Goblet Squat", muscle: "Legs", equipment: "dumbbells", met: 5, cue: "Hold the bell at your chest, elbows inside the knees at the bottom." },
  { name: "Dumbbell Romanian Deadlift", muscle: "Hamstrings", equipment: "dumbbells", met: 5, cue: "Soft knees, hinge at the hips, flat back." },
  { name: "Dumbbell Bench Press", muscle: "Chest", equipment: "dumbbells", met: 5, cue: "Shoulder blades pinned back, press up and slightly in." },
  { name: "Dumbbell Row", muscle: "Back", equipment: "dumbbells", met: 5, cue: "Pull the elbow toward your hip, don't twist." },
  { name: "Dumbbell Shoulder Press", muscle: "Shoulders", equipment: "dumbbells", met: 5, cue: "Ribs down, press overhead without arching." },
  { name: "Dumbbell Curl", muscle: "Biceps", equipment: "dumbbells", met: 3.5, cue: "Elbows pinned to your sides, no swinging." },
  { name: "Dumbbell Lateral Raise", muscle: "Shoulders", equipment: "dumbbells", met: 3.5, cue: "Lead with elbows, stop at shoulder height." },
  { name: "Barbell Back Squat", muscle: "Legs", equipment: "gym", met: 6, cue: "Bar over mid-foot, brace, break at hips and knees together." },
  { name: "Barbell Deadlift", muscle: "Posterior chain", equipment: "gym", met: 6, cue: "Bar close to shins, push the floor away, lock out with glutes." },
  { name: "Barbell Bench Press", muscle: "Chest", equipment: "gym", met: 5, cue: "Feet planted, touch mid-chest, press back over shoulders." },
  { name: "Overhead Press", muscle: "Shoulders", equipment: "gym", met: 5, cue: "Squeeze glutes, press the bar in a straight line overhead." },
  { name: "Lat Pulldown", muscle: "Back", equipment: "gym", met: 4.5, cue: "Pull bar to upper chest, drive elbows down." },
  { name: "Seated Cable Row", muscle: "Back", equipment: "gym", met: 4.5, cue: "Tall chest, pull to your stomach, squeeze shoulder blades." },
  { name: "Leg Press", muscle: "Legs", equipment: "gym", met: 5, cue: "Lower until knees reach ~90°, don't lock out hard." },
  { name: "Pull-up", muscle: "Back", equipment: "gym", met: 8, cue: "Start from a dead hang, chin over the bar. Use assistance as needed." },
  { name: "Rowing Machine", muscle: "Cardio", equipment: "gym", met: 7, cue: "Legs, then hips, then arms; reverse on the way back." },
  { name: "Stationary Bike", muscle: "Cardio", equipment: "gym", met: 6.8, cue: "Set seat so the knee is slightly bent at the bottom." },
];

export interface Food {
  name: string;
  serving: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export const FOODS: Food[] = [
  { name: "Egg (large)", serving: "1 egg", calories: 72, protein_g: 6.3, carbs_g: 0.4, fat_g: 4.8 },
  { name: "Egg whites", serving: "100 g", calories: 52, protein_g: 10.9, carbs_g: 0.7, fat_g: 0.2 },
  { name: "Chicken breast, cooked", serving: "100 g", calories: 165, protein_g: 31, carbs_g: 0, fat_g: 3.6 },
  { name: "Salmon, cooked", serving: "100 g", calories: 208, protein_g: 22, carbs_g: 0, fat_g: 13 },
  { name: "Tuna, canned in water", serving: "100 g", calories: 116, protein_g: 26, carbs_g: 0, fat_g: 0.8 },
  { name: "Lean ground beef (90%)", serving: "100 g", calories: 217, protein_g: 26, carbs_g: 0, fat_g: 12 },
  { name: "Tofu, firm", serving: "100 g", calories: 144, protein_g: 17, carbs_g: 3, fat_g: 9 },
  { name: "Greek yogurt, nonfat", serving: "170 g cup", calories: 100, protein_g: 17, carbs_g: 6, fat_g: 0.7 },
  { name: "Cottage cheese, low-fat", serving: "1/2 cup", calories: 90, protein_g: 12, carbs_g: 5, fat_g: 2.5 },
  { name: "Milk, 2%", serving: "1 cup", calories: 122, protein_g: 8, carbs_g: 12, fat_g: 4.8 },
  { name: "Whey protein shake", serving: "1 scoop", calories: 120, protein_g: 24, carbs_g: 3, fat_g: 1.5 },
  { name: "Oatmeal, cooked", serving: "1 cup", calories: 154, protein_g: 6, carbs_g: 27, fat_g: 3 },
  { name: "Brown rice, cooked", serving: "1 cup", calories: 216, protein_g: 5, carbs_g: 45, fat_g: 1.8 },
  { name: "White rice, cooked", serving: "1 cup", calories: 205, protein_g: 4.3, carbs_g: 45, fat_g: 0.4 },
  { name: "Whole wheat bread", serving: "1 slice", calories: 81, protein_g: 4, carbs_g: 14, fat_g: 1.1 },
  { name: "Pasta, cooked", serving: "1 cup", calories: 221, protein_g: 8, carbs_g: 43, fat_g: 1.3 },
  { name: "Sweet potato, baked", serving: "1 medium", calories: 103, protein_g: 2.3, carbs_g: 24, fat_g: 0.2 },
  { name: "Potato, baked", serving: "1 medium", calories: 161, protein_g: 4.3, carbs_g: 37, fat_g: 0.2 },
  { name: "Quinoa, cooked", serving: "1 cup", calories: 222, protein_g: 8, carbs_g: 39, fat_g: 3.6 },
  { name: "Black beans, cooked", serving: "1/2 cup", calories: 114, protein_g: 7.6, carbs_g: 20, fat_g: 0.5 },
  { name: "Lentils, cooked", serving: "1/2 cup", calories: 115, protein_g: 9, carbs_g: 20, fat_g: 0.4 },
  { name: "Banana", serving: "1 medium", calories: 105, protein_g: 1.3, carbs_g: 27, fat_g: 0.4 },
  { name: "Apple", serving: "1 medium", calories: 95, protein_g: 0.5, carbs_g: 25, fat_g: 0.3 },
  { name: "Blueberries", serving: "1 cup", calories: 84, protein_g: 1.1, carbs_g: 21, fat_g: 0.5 },
  { name: "Orange", serving: "1 medium", calories: 62, protein_g: 1.2, carbs_g: 15, fat_g: 0.2 },
  { name: "Broccoli, steamed", serving: "1 cup", calories: 55, protein_g: 3.7, carbs_g: 11, fat_g: 0.6 },
  { name: "Spinach, raw", serving: "2 cups", calories: 14, protein_g: 1.7, carbs_g: 2.2, fat_g: 0.2 },
  { name: "Mixed salad greens", serving: "2 cups", calories: 18, protein_g: 1.5, carbs_g: 3.5, fat_g: 0.2 },
  { name: "Carrots", serving: "1 cup", calories: 52, protein_g: 1.2, carbs_g: 12, fat_g: 0.3 },
  { name: "Avocado", serving: "1/2 fruit", calories: 120, protein_g: 1.5, carbs_g: 6, fat_g: 11 },
  { name: "Almonds", serving: "28 g (23 nuts)", calories: 164, protein_g: 6, carbs_g: 6, fat_g: 14 },
  { name: "Peanut butter", serving: "2 tbsp", calories: 190, protein_g: 7, carbs_g: 7, fat_g: 16 },
  { name: "Olive oil", serving: "1 tbsp", calories: 119, protein_g: 0, carbs_g: 0, fat_g: 13.5 },
  { name: "Butter", serving: "1 tbsp", calories: 102, protein_g: 0.1, carbs_g: 0, fat_g: 11.5 },
  { name: "Cheddar cheese", serving: "28 g slice", calories: 113, protein_g: 7, carbs_g: 0.4, fat_g: 9.3 },
  { name: "Hummus", serving: "2 tbsp", calories: 70, protein_g: 2, carbs_g: 4, fat_g: 5 },
  { name: "Dark chocolate (70%)", serving: "28 g", calories: 170, protein_g: 2.2, carbs_g: 13, fat_g: 12 },
  { name: "Pizza, cheese", serving: "1 slice", calories: 285, protein_g: 12, carbs_g: 36, fat_g: 10 },
  { name: "Cheeseburger", serving: "1 burger", calories: 535, protein_g: 28, carbs_g: 40, fat_g: 29 },
  { name: "French fries", serving: "medium", calories: 365, protein_g: 4, carbs_g: 48, fat_g: 17 },
  { name: "Soda (cola)", serving: "355 ml can", calories: 140, protein_g: 0, carbs_g: 39, fat_g: 0 },
  { name: "Orange juice", serving: "1 cup", calories: 112, protein_g: 1.7, carbs_g: 26, fat_g: 0.5 },
  { name: "Coffee, black", serving: "1 cup", calories: 2, protein_g: 0.3, carbs_g: 0, fat_g: 0 },
  { name: "Latte, whole milk", serving: "16 oz", calories: 220, protein_g: 12, carbs_g: 18, fat_g: 11 },
];

export interface TemplateExercise {
  name: string;
  sets: number;
  reps: number;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  description: string;
  equipment: Exercise["equipment"];
  level: "beginner" | "intermediate" | "advanced";
  duration_min: number;
  intensity: "light" | "moderate" | "vigorous";
  exercises: TemplateExercise[];
}

export const TEMPLATES: WorkoutTemplate[] = [
  {
    id: "home-full-body",
    name: "Home Full Body",
    description: "No equipment, hits every major muscle group. Great 3×/week starter.",
    equipment: "none",
    level: "beginner",
    duration_min: 30,
    intensity: "moderate",
    exercises: [
      { name: "Bodyweight Squat", sets: 3, reps: 15 },
      { name: "Push-up", sets: 3, reps: 10 },
      { name: "Lunge", sets: 3, reps: 10 },
      { name: "Glute Bridge", sets: 3, reps: 15 },
      { name: "Superman", sets: 3, reps: 12 },
      { name: "Plank", sets: 3, reps: 30 },
    ],
  },
  {
    id: "hiit-burner",
    name: "HIIT Fat Burner",
    description: "20 minutes of intervals: 40s work / 20s rest. High calorie burn.",
    equipment: "none",
    level: "intermediate",
    duration_min: 20,
    intensity: "vigorous",
    exercises: [
      { name: "Jumping Jack", sets: 4, reps: 40 },
      { name: "Burpee", sets: 4, reps: 10 },
      { name: "Mountain Climber", sets: 4, reps: 30 },
      { name: "Bodyweight Squat", sets: 4, reps: 20 },
    ],
  },
  {
    id: "db-upper",
    name: "Dumbbell Upper Body",
    description: "Push and pull with a pair of dumbbells.",
    equipment: "dumbbells",
    level: "beginner",
    duration_min: 40,
    intensity: "moderate",
    exercises: [
      { name: "Dumbbell Bench Press", sets: 3, reps: 10 },
      { name: "Dumbbell Row", sets: 3, reps: 10 },
      { name: "Dumbbell Shoulder Press", sets: 3, reps: 10 },
      { name: "Dumbbell Lateral Raise", sets: 3, reps: 12 },
      { name: "Dumbbell Curl", sets: 3, reps: 12 },
    ],
  },
  {
    id: "db-lower",
    name: "Dumbbell Lower Body",
    description: "Legs and glutes with dumbbells.",
    equipment: "dumbbells",
    level: "beginner",
    duration_min: 40,
    intensity: "moderate",
    exercises: [
      { name: "Dumbbell Goblet Squat", sets: 4, reps: 10 },
      { name: "Dumbbell Romanian Deadlift", sets: 3, reps: 10 },
      { name: "Lunge", sets: 3, reps: 10 },
      { name: "Glute Bridge", sets: 3, reps: 15 },
      { name: "Dead Bug", sets: 3, reps: 10 },
    ],
  },
  {
    id: "gym-push",
    name: "Gym Push Day",
    description: "Chest, shoulders and triceps.",
    equipment: "gym",
    level: "intermediate",
    duration_min: 55,
    intensity: "moderate",
    exercises: [
      { name: "Barbell Bench Press", sets: 4, reps: 8 },
      { name: "Overhead Press", sets: 3, reps: 8 },
      { name: "Dumbbell Bench Press", sets: 3, reps: 10 },
      { name: "Dumbbell Lateral Raise", sets: 3, reps: 15 },
      { name: "Push-up", sets: 2, reps: 15 },
    ],
  },
  {
    id: "gym-pull",
    name: "Gym Pull Day",
    description: "Back and biceps.",
    equipment: "gym",
    level: "intermediate",
    duration_min: 55,
    intensity: "moderate",
    exercises: [
      { name: "Barbell Deadlift", sets: 3, reps: 5 },
      { name: "Pull-up", sets: 3, reps: 8 },
      { name: "Seated Cable Row", sets: 3, reps: 10 },
      { name: "Lat Pulldown", sets: 3, reps: 12 },
      { name: "Dumbbell Curl", sets: 3, reps: 12 },
    ],
  },
  {
    id: "gym-legs",
    name: "Gym Leg Day",
    description: "Quads, hamstrings, glutes.",
    equipment: "gym",
    level: "intermediate",
    duration_min: 55,
    intensity: "vigorous",
    exercises: [
      { name: "Barbell Back Squat", sets: 4, reps: 6 },
      { name: "Dumbbell Romanian Deadlift", sets: 3, reps: 10 },
      { name: "Leg Press", sets: 3, reps: 12 },
      { name: "Lunge", sets: 3, reps: 10 },
      { name: "Plank", sets: 3, reps: 45 },
    ],
  },
  {
    id: "cardio-walk",
    name: "Steady Cardio Walk",
    description: "Low-impact fat burning. Perfect for rest days or Food mode.",
    equipment: "none",
    level: "beginner",
    duration_min: 45,
    intensity: "light",
    exercises: [{ name: "Brisk Walk", sets: 1, reps: 45 }],
  },
];
