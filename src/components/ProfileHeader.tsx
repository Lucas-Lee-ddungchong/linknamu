import Image from "next/image";

type Props = { name: string; bio: string; photo?: string };

export default function ProfileHeader({ name, bio, photo }: Props) {
  return (
    <header className="text-center">
      {photo ? (
        <Image
          src={photo}
          alt={`${name} 프로필 사진`}
          width={128}
          height={128}
          priority
          className="mx-auto h-32 w-32 rounded-full object-cover"
        />
      ) : (
        <div
          aria-hidden="true"
          className="mx-auto grid h-32 w-32 place-items-center rounded-full bg-accent text-5xl font-bold text-on-accent"
        >
          {Array.from(name)[0]}
        </div>
      )}
      <h1 className="mt-5 text-2xl font-bold">{name}</h1>
      <p className="mt-2 text-muted">{bio}</p>
    </header>
  );
}
