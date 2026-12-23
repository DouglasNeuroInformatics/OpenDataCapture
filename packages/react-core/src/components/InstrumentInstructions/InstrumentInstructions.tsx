export type InstrumentInstructionsProps = {
  instructions: string[];
};

export const InstrumentInstructions = ({ instructions }: InstrumentInstructionsProps) => {
  return (
    <>
      {instructions.map((instruction, index) => (
        // Keyed by index because an instrument may repeat an instruction.
        <p className="text-muted-foreground text-sm whitespace-pre-line" key={index}>
          {instruction}
        </p>
      ))}
    </>
  );
};
