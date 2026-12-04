import { AirportExperience } from '../components/airport-experience';

export default async function HomePage() {
  return (
    <>
      <title>TinyHKG — Hong Kong International Airport in 3D</title>
      <meta name="description" content="Explore a full-screen 3D miniature map of Hong Kong International Airport." />
      <AirportExperience />
    </>
  );
}

export const getConfig = async () => {
  return {
    render: 'static',
  } as const;
};
