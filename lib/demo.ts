import type { ServiceKey } from "./services";

// Shown until the Google Sheet is connected, so the game can be tried right after deploying
const D: [string, string, ServiceKey][] = [
  ["Inside Out", "2015", "disney"],
  ["Diary of a Wimpy Kid", "2021", "disney"],
  ["Encanto", "2021", "disney"],
  ["Toy Story", "1995", "disney"],
  ["Moana", "2016", "disney"],
  ["Up", "2009", "disney"],
  ["Klaus", "2019", "netflix"],
  ["The Mitchells vs. the Machines", "2021", "netflix"],
  ["KPop Demon Hunters", "2025", "netflix"],
  ["Leo", "2023", "netflix"],
  ["Dog Man", "2025", "prime"],
  ["Wonka", "2023", "prime"],
  ["Wolfwalkers", "2020", "apple"],
  ["Luck", "2022", "apple"],
  ["Paddington 2", "2017", "hbo"],
  ["My Neighbor Totoro", "1988", "hbo"],
];

export const DEMO_MOVIES = D.map(([title, year, s]) => ({
  row: 0,
  title,
  year,
  poster: "",
  watched: false,
  favorite: false,
  available: true,
  services: [s],
}));
