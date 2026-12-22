export type ClubFinanceClub = {
  slug: string;
  name: string;
  city: string;
  address: string;
};

export type ClubFinanceAccount = {
  userId: string | null;
  login: string;
  name: string;
  promotionUntil: string | null;
  clubs: ClubFinanceClub[];
};
